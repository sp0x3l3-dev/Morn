use super::{types::*, vault::Vault};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
use tokio::sync::oneshot;

// Verified Java profile for _sp0x3I_ (capital I). Never grant access by name.
pub(crate) const OWNER: &str = "3394d324e6404501876865da3bba284e";

fn storage(_: rusqlite::Error) -> Issue {
    Issue::Storage
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prompt {
    pub user_code: String,
    pub verification_uri: String,
    pub expires_at: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub stage: Stage,
    pub prompt: Option<Prompt>,
}

pub struct Attempt {
    pub id: u64,
    pub progress: Arc<Mutex<Progress>>,
    pub cancel: oneshot::Sender<()>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub profile: Profile,
    pub active: bool,
    pub signed_in: bool,
    pub offline_ready: bool,
    pub refreshing: bool,
    pub removing: bool,
    pub needs_login: bool,
    pub issue: Option<Issue>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub client_id: Option<String>,
    pub fixed_client: bool,
    pub accounts: Vec<Player>,
    pub progress: Option<Progress>,
    pub issue: Option<Issue>,
}

pub struct Store {
    db: Connection,
    vault: Box<dyn Vault>,
    fixed: Option<String>,
    pub login: Option<Attempt>,
    pub error: Option<Issue>,
    pub sessions: HashMap<String, GameSession>,
    pub refreshing: HashMap<String, u64>,
    pub issues: HashMap<String, Issue>,
    pub retry_at: HashMap<String, u64>,
    sequence: u64,
}

impl Store {
    pub fn new(db: Connection, vault: Box<dyn Vault>, configured: Option<&str>) -> Result<Self> {
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS accounts (
            id TEXT PRIMARY KEY NOT NULL,
            client TEXT NOT NULL,
            profile TEXT NOT NULL,
            state TEXT NOT NULL CHECK(state IN ('ready','reauth','removing')),
            active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1))
        ) STRICT;
        CREATE UNIQUE INDEX IF NOT EXISTS one_current_account ON accounts(active) WHERE active=1;
        CREATE TABLE IF NOT EXISTS offline_sessions (
            id TEXT PRIMARY KEY NOT NULL, expires INTEGER NOT NULL
        ) STRICT;",
        )
        .map_err(storage)?;
        let fixed = configured
            .filter(|s| !s.trim().is_empty())
            .map(client_id)
            .transpose()?;
        Ok(Self {
            db,
            vault,
            fixed,
            login: None,
            error: None,
            sequence: 0,
            sessions: HashMap::new(),
            refreshing: HashMap::new(),
            issues: HashMap::new(),
            retry_at: HashMap::new(),
        })
    }

    pub fn ticket(&mut self) -> u64 {
        self.sequence += 1;
        self.sequence
    }

    pub fn client(&self) -> Result<Option<String>> {
        if let Some(value) = &self.fixed {
            return Ok(Some(value.clone()));
        }
        self.db
            .query_row(
                "SELECT value FROM settings WHERE key='microsoft.client_id'",
                [],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(storage)?
            .as_deref()
            .map(client_id)
            .transpose()
    }

    #[cfg(test)]
    pub fn configure(&mut self, raw: &str) -> Result<()> {
        let id = client_id(raw)?;
        if self.fixed.is_some() || self.login.is_some() || !self.ids()?.is_empty() {
            return Err(Issue::LockedClient);
        }
        self.db
            .execute(
                "INSERT INTO settings(key,value) VALUES('microsoft.client_id',?1)
            ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                [&id],
            )
            .map_err(storage)?;
        self.error = None;
        Ok(())
    }

    pub fn view(&self) -> Result<View> {
        let client = self.client()?;
        let mut query = self
            .db
            .prepare("SELECT id,client,profile,state,active FROM accounts ORDER BY rowid")
            .map_err(storage)?;
        let mut rows = query.query([]).map_err(storage)?;
        let mut accounts = vec![];
        while let Some(row) = rows.next().map_err(storage)? {
            let id: String = row.get(0).map_err(storage)?;
            let original: String = row.get(1).map_err(storage)?;
            let profile: Profile = serde_json::from_str(&row.get::<_, String>(2).map_err(storage)?)
                .map_err(|_| Issue::Storage)?;
            if profile.id != id {
                return Err(Issue::Storage);
            }
            let state: String = row.get(3).map_err(storage)?;
            let ready = state == "ready" && Some(&original) == client.as_ref();
            accounts.push(Player {
                profile,
                active: row.get(4).map_err(storage)?,
                signed_in: ready && self.sessions.get(&id).is_some_and(|s| s.valid_for(0)),
                offline_ready: ready && self.offline_available(&id)?,
                refreshing: self.refreshing.contains_key(&id),
                removing: state == "removing",
                needs_login: !ready,
                issue: self.issues.get(&id).copied(),
            });
        }
        let progress = self
            .login
            .as_ref()
            .map(|a| {
                a.progress
                    .lock()
                    .map(|p| p.clone())
                    .map_err(|_| Issue::Storage)
            })
            .transpose()?;
        Ok(View {
            client_id: client,
            fixed_client: self.fixed.is_some(),
            accounts,
            progress,
            issue: self.error,
        })
    }

    fn offline_key(client: &str, id: &str) -> String {
        format!("offline:{client}:{id}")
    }

    fn offline_expiry(&self, id: &str) -> Result<u64> {
        self.db
            .query_row(
                "SELECT expires FROM offline_sessions WHERE id=?1",
                [id],
                |r| r.get(0),
            )
            .optional()
            .map_err(storage)
            .map(|v| v.unwrap_or(0))
    }

    fn offline_available(&self, id: &str) -> Result<bool> {
        Ok(self.sessions.get(id).is_some_and(|s| s.valid_for(45))
            || self.offline_expiry(id)? > now().saturating_add(45))
    }

    // A previously verified, unexpired Minecraft access token is cached only in
    // the OS credential vault. Failure to cache must not prevent normal sign-in.
    fn cache_offline(&self, client: &str, id: &str, session: &GameSession) -> Result<()> {
        self.clear_offline_marker(id)?;
        if session.valid_for(45) {
            let saved = Secret(format!("{}\n{}", session.expires_at, session.access.0));
            self.vault.put(&Self::offline_key(client, id), &saved)?;
            self.db
                .execute(
                    "INSERT OR REPLACE INTO offline_sessions(id,expires) VALUES(?1,?2)",
                    params![id, session.expires_at],
                )
                .map_err(storage)?;
        }
        Ok(())
    }

    fn clear_offline_marker(&self, id: &str) -> Result<()> {
        self.db
            .execute("DELETE FROM offline_sessions WHERE id=?1", [id])
            .map_err(storage)?;
        Ok(())
    }

    pub fn offline_session(&self) -> Result<(Profile, String, Secret)> {
        let id = self.active()?.ok_or(Issue::Reauthenticate)?;
        let (client, state) = self.record(&id)?;
        if state != "ready" || Some(&client) != self.client()?.as_ref() {
            return Err(Issue::Reauthenticate);
        }
        let player = self
            .view()?
            .accounts
            .into_iter()
            .find(|p| p.active && p.profile.id == id)
            .ok_or(Issue::Reauthenticate)?;
        if let Some(session) = self.sessions.get(&id).filter(|s| s.valid_for(45)) {
            return Ok((player.profile, client, Secret(session.access.0.clone())));
        }
        if self.offline_expiry(&id)? <= now().saturating_add(45) {
            return Err(Issue::Reauthenticate);
        }
        let saved = self.vault.get(&Self::offline_key(&client, &id))?;
        let (expiry, token) = saved.0.split_once('\n').ok_or(Issue::Reauthenticate)?;
        let expiry = expiry.parse::<u64>().map_err(|_| Issue::Reauthenticate)?;
        if expiry <= now().saturating_add(45) || token.is_empty() {
            return Err(Issue::Reauthenticate);
        }
        Ok((player.profile, client, Secret(token.to_owned())))
    }

    pub fn ids(&self) -> Result<Vec<String>> {
        let mut stmt = self
            .db
            .prepare("SELECT id FROM accounts")
            .map_err(storage)?;
        let rows = stmt.query_map([], |r| r.get(0)).map_err(storage)?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(storage)
    }

    pub fn active(&self) -> Result<Option<String>> {
        self.db
            .query_row(
                "SELECT id FROM accounts WHERE active=1 AND state='ready'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(storage)
    }

    // Select a previously enrolled profile only when the user left no other selection.
    // Background refresh must still obtain a real Minecraft session from the OS vault.
    pub fn restore_owner(&mut self) -> Result<bool> {
        let players = self.view()?.accounts;
        if players.iter().any(|p| p.active)
            || !players
                .iter()
                .any(|p| p.profile.id == OWNER && !p.needs_login && !p.removing)
        {
            return Ok(false);
        }
        self.select(OWNER)?;
        Ok(true)
    }

    fn record(&self, id: &str) -> Result<(String, String)> {
        self.db
            .query_row("SELECT client,state FROM accounts WHERE id=?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()
            .map_err(storage)?
            .ok_or(Issue::Reauthenticate)
    }

    pub fn select(&mut self, id: &str) -> Result<()> {
        let (client, state) = self.record(id)?;
        if state == "removing" || Some(client) != self.client()? {
            return Err(Issue::Reauthenticate);
        }
        let tx = self.db.transaction().map_err(storage)?;
        tx.execute("UPDATE accounts SET active=0 WHERE active=1", [])
            .map_err(storage)?;
        tx.execute("UPDATE accounts SET active=1 WHERE id=?1", [id])
            .map_err(storage)?;
        tx.commit().map_err(storage)?;
        self.error = None;
        Ok(())
    }

    pub fn enroll(&mut self, client: &str, verified: Verified, refresh: &Secret) -> Result<()> {
        let id = verified.profile.id.clone();
        let encoded = serde_json::to_string(&verified.profile).map_err(|_| Issue::Storage)?;
        // Record a cleanup target before writing to the external vault, even across a crash.
        let inserted = self.db.execute(
            "INSERT OR IGNORE INTO accounts(id,client,profile,state) VALUES(?1,?2,?3,'removing')",
            params![id,client,encoded]).map_err(storage)? != 0;
        if !inserted {
            let (owner, state) = self.record(&id)?;
            if owner != client || state == "removing" {
                return Err(Issue::LockedClient);
            }
        }
        self.refreshing.remove(&id);
        if let Err(error) = self.vault.put(&format!("{client}:{id}"), refresh) {
            if inserted {
                self.db
                    .execute("DELETE FROM accounts WHERE id=?1", [&id])
                    .map_err(storage)?;
            }
            return Err(error);
        }
        let tx = self.db.transaction().map_err(storage)?;
        tx.execute("UPDATE accounts SET active=0 WHERE active=1", [])
            .map_err(storage)?;
        tx.execute(
            "UPDATE accounts SET active=1,profile=?1,state='ready' WHERE id=?2",
            params![encoded, id],
        )
        .map_err(storage)?;
        tx.commit().map_err(storage)?;
        self.issues.remove(&id);
        self.retry_at.remove(&id);
        let _ = self.cache_offline(client, &id, &verified.session);
        self.sessions.insert(id, verified.session);
        Ok(())
    }

    pub fn begin_refresh(
        &mut self,
        id: &str,
        force: bool,
    ) -> Result<Option<(u64, String, Secret)>> {
        if self.refreshing.contains_key(id) {
            return Ok(None);
        }
        if !force
            && (self.sessions.get(id).is_some_and(|s| s.valid_for(300))
                || self.retry_at.get(id).is_some_and(|v| *v > now()))
        {
            return Ok(None);
        }
        let (client, state) = self.record(id)?;
        if state != "ready" || Some(&client) != self.client()?.as_ref() {
            return Err(Issue::Reauthenticate);
        }
        let refresh = match self.vault.get(&format!("{client}:{id}")) {
            Ok(s) => s,
            Err(error) => {
                self.failed(id, error)?;
                return Err(error);
            }
        };
        let ticket = self.ticket();
        self.refreshing.insert(id.to_owned(), ticket);
        Ok(Some((ticket, client, refresh)))
    }

    pub fn rotate(&self, id: &str, ticket: u64, secret: &Secret) -> Result<()> {
        if self.refreshing.get(id) != Some(&ticket) {
            return Err(Issue::Cancelled);
        }
        let (client, _) = self.record(id)?;
        self.vault.put(&format!("{client}:{id}"), secret)
    }

    pub fn complete_refresh(
        &mut self,
        id: &str,
        ticket: u64,
        result: Result<Verified>,
    ) -> Result<()> {
        if self.refreshing.get(id) != Some(&ticket) {
            return Ok(());
        }
        self.refreshing.remove(id);
        let verified = match result {
            Ok(data) if data.profile.id == id => data,
            Ok(_) => return self.failed(id, Issue::WrongPlayer),
            Err(issue) => return self.failed(id, issue),
        };
        let encoded = serde_json::to_string(&verified.profile).map_err(|_| Issue::Storage)?;
        self.db
            .execute(
                "UPDATE accounts SET profile=?1 WHERE id=?2 AND state='ready'",
                params![encoded, id],
            )
            .map_err(storage)?;
        let (client, _) = self.record(id)?;
        let _ = self.cache_offline(&client, id, &verified.session);
        self.sessions.insert(id.to_owned(), verified.session);
        self.issues.remove(id);
        self.retry_at.remove(id);
        Ok(())
    }

    fn failed(&mut self, id: &str, error: Issue) -> Result<()> {
        self.issues.insert(id.to_owned(), error);
        self.retry_at.insert(
            id.to_owned(),
            now()
                + if error == Issue::RateLimited {
                    600
                } else if id == OWNER
                    && matches!(error, Issue::Network | Issue::Service | Issue::Vault)
                {
                    20
                } else {
                    180
                },
        );
        if !matches!(
            error,
            Issue::Network | Issue::RateLimited | Issue::Service | Issue::Vault
        ) {
            self.sessions.remove(id);
            self.clear_offline_marker(id)?;
            let (client, _) = self.record(id)?;
            let _ = self.vault.remove(&Self::offline_key(&client, id));
        }
        if matches!(
            error,
            Issue::Reauthenticate | Issue::Denied | Issue::WrongPlayer | Issue::Suspended
        ) {
            let (client, _) = self.record(id)?;
            self.db
                .execute("UPDATE accounts SET state='reauth' WHERE id=?1", [id])
                .map_err(storage)?;
            self.vault.remove(&format!("{client}:{id}"))?;
        }
        Ok(())
    }

    pub fn cancel(&mut self) {
        if let Some(attempt) = self.login.take() {
            let _ = attempt.cancel.send(());
        }
        self.error = None;
    }

    pub fn logout(&mut self, id: &str) -> Result<()> {
        let (client, _) = self.record(id)?;
        self.sessions.remove(id);
        self.refreshing.remove(id);
        self.retry_at.remove(id);
        self.issues.remove(id);
        self.db
            .execute(
                "UPDATE accounts SET state='removing',active=0 WHERE id=?1",
                [id],
            )
            .map_err(storage)?;
        // Leave a visible retry row when the OS credential store is locked.
        self.clear_offline_marker(id)?;
        self.vault.remove(&Self::offline_key(&client, id))?;
        self.vault.remove(&format!("{client}:{id}"))?;
        self.db
            .execute("DELETE FROM accounts WHERE id=?1", [id])
            .map_err(storage)?;
        Ok(())
    }

    pub fn logout_all(&mut self) -> Result<()> {
        self.cancel();
        let mut problem = None;
        for id in self.ids()? {
            if let Err(issue) = self.logout(&id) {
                problem = Some(issue);
            }
        }
        problem.map_or(Ok(()), Err)
    }
}
