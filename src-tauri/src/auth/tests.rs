use super::{
    api::{Api, Poll, Response},
    skin,
    store::Store,
    types::*,
    vault::Vault,
};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex},
};
use zeroize::Zeroizing;

const CLIENT: &str = "d2f26b4e-19e5-4631-8bc1-ecceba7977b5";
const A: &str = "0ac28f3ba5b7401087ad8c75e47fa661";
const B: &str = "66dc270c27374dff9f8ca9f73b21bbe6";

// This transport is compiled only by cargo test. Every call consumes an expected response.
pub struct Script {
    replies: VecDeque<(u16, Value)>,
    seen: Vec<reqwest::Request>,
}

impl Script {
    pub fn reply(&mut self, request: reqwest::Request) -> Result<Response> {
        self.seen.push(request);
        let (status, body) = self.replies.pop_front().expect("unexpected HTTP request");
        Ok(Response {
            status,
            bytes: Zeroizing::new(serde_json::to_vec(&body).unwrap()),
        })
    }
}

fn scripted(replies: Vec<(u16, Value)>) -> Api {
    let mut api = Api::new().unwrap();
    api.script = Some(Mutex::new(Script {
        replies: replies.into(),
        seen: Vec::new(),
    }));
    api
}

fn successful() -> Vec<(u16, Value)> {
    vec![
        (
            200,
            json!({"Token":"test-xbox","DisplayClaims":{"xui":[{"uhs":"42"}]}}),
        ),
        (
            200,
            json!({"Token":"test-xsts","DisplayClaims":{"xui":[{"uhs":"42"}]}}),
        ),
        (200, json!({"access_token":"test-game","expires_in":86400})),
        (200, json!({"items":[{"name":"game_minecraft"}]})),
        (
            200,
            json!({"id":A,"name":"Tester","skins":[],"capes":[{
                "id":"cape","state":"ACTIVE","alias":"Test","url":format!("https://textures.minecraft.net/texture/{A}{B}")
            }]}),
        ),
    ]
}

#[tokio::test]
async fn complete_chain_and_request_boundaries() {
    let mut replies = vec![
        (
            200,
            json!({"device_code":"test-device","user_code":"TEST-ONLY","verification_uri":"https://www.microsoft.com/link","expires_in":900,"interval":5}),
        ),
        (400, json!({"error":"authorization_pending"})),
        (400, json!({"error":"slow_down"})),
        (
            200,
            json!({"access_token":"test-access","refresh_token":"test-refresh"}),
        ),
    ];
    replies.extend(successful());
    let api = scripted(replies);
    let device = api.device(CLIENT).await.unwrap();
    assert!(matches!(
        api.poll(CLIENT, &device.device_code).await,
        Ok(Poll::Pending)
    ));
    assert!(matches!(
        api.poll(CLIENT, &device.device_code).await,
        Ok(Poll::SlowDown)
    ));
    let Poll::Granted(tokens) = api.poll(CLIENT, &device.device_code).await.unwrap() else {
        panic!("not granted")
    };
    let player = api.verify(&tokens.access_token, |_| {}).await.unwrap();
    assert_eq!(player.profile.id, A);
    assert!(player.profile.capes[0].active);
    assert!(player.session.valid_for(3600));
    let script = api.script.as_ref().unwrap().lock().unwrap();
    assert!(script.replies.is_empty());
    let calls = &script.seen;
    assert_eq!(calls.len(), 9);
    let body =
        |i: usize| std::str::from_utf8(calls[i].body().unwrap().as_bytes().unwrap()).unwrap();
    assert!(body(0).contains("scope=XboxLive.signin+offline_access"));
    assert!(body(1).contains("device_code=test-device"));
    assert!(body(4).contains("d=test-access"));
    assert!(body(5).contains("rp://api.minecraftservices.com/"));
    assert!(body(6).contains("XBL3.0 x=42;test-xsts"));
    assert_eq!(calls[7].url().path(), "/entitlements/mcstore");
    assert_eq!(calls[8].url().path(), "/minecraft/profile");
    assert!(calls[..7]
        .iter()
        .all(|r| r.headers().get("authorization").is_none()));
    assert!(calls[7..]
        .iter()
        .all(|r| r.headers()["authorization"] == "Bearer test-game"));
    assert!(calls
        .iter()
        .all(|r| r.url().scheme() == "https" && r.url().query().is_none()));
}

#[tokio::test]
async fn rejects_missing_java_ownership_profile_mixups_and_unapproved_apps() {
    for (index, status, body, issue) in [
        (
            2,
            403,
            json!({"errorMessage":"Invalid app registration"}),
            Issue::Registration,
        ),
        (
            2,
            403,
            json!({"error":"ForbiddenOperationException"}),
            Issue::Minecraft,
        ),
        (
            3,
            200,
            json!({"items":[{"name":"game_minecraft_bedrock"}]}),
            Issue::Ownership,
        ),
        (3, 200, json!({"items":[]}), Issue::Ownership),
        (4, 404, json!({}), Issue::Profile),
        (
            1,
            200,
            json!({"Token":"test","DisplayClaims":{"xui":[{"uhs":"99"}]}}),
            Issue::WrongPlayer,
        ),
        (0, 429, json!({}), Issue::RateLimited),
    ] {
        let mut replies = successful();
        replies.truncate(index + 1);
        replies[index] = (status, body);
        assert_eq!(
            scripted(replies)
                .verify(&Secret("synthetic".into()), |_| {})
                .await
                .err(),
            Some(issue)
        );
    }
}

#[tokio::test]
async fn xbox_errors_are_actionable() {
    for (xerr, issue) in [
        (2148916227u64, Issue::Suspended),
        (2148916233, Issue::NoXbox),
        (2148916235, Issue::Region),
        (2148916236, Issue::Age),
        (2148916237, Issue::Age),
        (2148916238, Issue::Child),
    ] {
        let api = scripted(vec![successful().remove(0), (401, json!({"XErr":xerr}))]);
        assert_eq!(
            api.verify(&Secret("synthetic".into()), |_| {}).await.err(),
            Some(issue)
        );
    }
}

#[tokio::test]
async fn expired_denied_and_revoked_are_distinct() {
    for (error, issue) in [
        ("expired_token", Issue::Expired),
        ("access_denied", Issue::Denied),
        ("invalid_client", Issue::UnauthorizedClient),
        ("invalid_grant", Issue::Reauthenticate),
    ] {
        let api = scripted(vec![(
            400,
            json!({"error":error,"error_description":"secret text"}),
        )]);
        assert_eq!(
            api.poll(CLIENT, &Secret("test-device".into())).await.err(),
            Some(issue)
        );
    }
}

#[tokio::test]
async fn refresh_rotation_or_retention() {
    let api = scripted(vec![
        (
            200,
            json!({"access_token":"next","refresh_token":"rotated"}),
        ),
        (200, json!({"access_token":"second"})),
    ]);
    let first = api.refresh(CLIENT, Secret("old".into())).await.unwrap();
    let token = first.refresh_token.unwrap();
    assert_eq!(token.0, "rotated");
    let second = api.refresh(CLIENT, token).await.unwrap();
    assert_eq!(second.refresh_token.unwrap().0, "rotated");
}

#[test]
fn addresses_cannot_redirect_codes_or_skin_requests() {
    assert!(!super::api::microsoft_url(
        "https://www.microsoft.com.example.org/link"
    ));
    assert!(!super::api::microsoft_url(
        "https://www.microsoft.com/link?redirect=bad"
    ));
    assert!(skin::texture_url("http://localhost/texture/test").is_none());
    assert!(skin::texture_url("https://textures.minecraft.net/texture/../../profile").is_none());
    assert!(skin::head(b"bad png").is_err());
    let mut png = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut png, 64, 64);
        enc.set_color(png::ColorType::Rgba);
        let mut writer = enc.write_header().unwrap();
        writer.write_image_data(&[255u8; 64 * 64 * 4]).unwrap();
    }
    assert!(skin::head(&png)
        .unwrap()
        .starts_with("data:image/png;base64,"));
}

#[derive(Clone, Default)]
struct Memory(Arc<Mutex<HashMap<String, String>>>, Arc<Mutex<bool>>);

impl Vault for Memory {
    fn get(&self, key: &str) -> Result<Secret> {
        self.0
            .lock()
            .unwrap()
            .get(key)
            .cloned()
            .map(Secret)
            .ok_or(Issue::Reauthenticate)
    }
    fn put(&self, key: &str, secret: &Secret) -> Result<()> {
        if *self.1.lock().unwrap() {
            return Err(Issue::Vault);
        }
        self.0.lock().unwrap().insert(key.into(), secret.0.clone());
        Ok(())
    }
    fn remove(&self, key: &str) -> Result<()> {
        if *self.1.lock().unwrap() {
            return Err(Issue::Vault);
        }
        self.0.lock().unwrap().remove(key);
        Ok(())
    }
}

#[test]
fn new_player_has_a_bundled_public_id_before_login() {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch("CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);")
        .unwrap();
    let id = super::bundled_client().expect("a public application ID must ship with Morn");
    let mut store = Store::new(db, Box::new(Memory::default()), Some(id)).unwrap();
    let view = store.view().unwrap();
    assert!(view.fixed_client && view.accounts.is_empty() && view.progress.is_none());
    assert_eq!(view.client_id, Some(client_id(id).unwrap()));
    assert_eq!(store.configure(CLIENT), Err(Issue::LockedClient));
}

fn state() -> (Store, Memory) {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch("CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);")
        .unwrap();
    let memory = Memory::default();
    let mut s = Store::new(db, Box::new(memory.clone()), None).unwrap();
    s.configure(CLIENT).unwrap();
    (s, memory)
}

fn game(id: &str) -> Verified {
    Verified {
        profile: Profile {
            id: id.into(),
            name: "Tester".into(),
            head: None,
            skins: vec![],
            capes: vec![],
        },
        session: GameSession {
            access: Secret("test-game".into()),
            expires_at: now() + 3600,
        },
    }
}

#[test]
fn multiple_accounts_and_no_tokens_in_view() {
    let (mut s, vault) = state();
    for id in [A, B, A] {
        s.enroll(CLIENT, game(id), &Secret("test-refresh".into()))
            .unwrap();
    }
    assert_eq!(s.active().unwrap().as_deref(), Some(A));
    assert_eq!(s.ids().unwrap().len(), 2);
    s.select(B).unwrap();
    assert_eq!(s.active().unwrap().as_deref(), Some(B));
    let serialized = serde_json::to_string(&s.view().unwrap()).unwrap();
    assert!(!serialized.contains("test-refresh") && !serialized.contains("test-game"));
    assert_eq!(s.configure(CLIENT), Err(Issue::LockedClient));
    s.logout_all().unwrap();
    assert!(
        s.ids().unwrap().is_empty() && s.sessions.is_empty() && vault.0.lock().unwrap().is_empty()
    );
}

#[test]
fn cannot_resurrect_a_signed_out_or_replaced_session() {
    let (mut s, vault) = state();
    s.enroll(CLIENT, game(A), &Secret("original".into()))
        .unwrap();
    let (ticket, _, _) = s.begin_refresh(A, true).unwrap().unwrap();
    assert!(s.begin_refresh(A, true).unwrap().is_none());
    s.logout(A).unwrap();
    assert_eq!(
        s.rotate(A, ticket, &Secret("late".into())),
        Err(Issue::Cancelled)
    );
    s.complete_refresh(A, ticket, Ok(game(A))).unwrap();
    assert!(s.sessions.is_empty() && vault.0.lock().unwrap().is_empty());
}

#[test]
fn only_network_errors_keep_an_existing_unexpired_session() {
    let (mut s, vault) = state();
    s.enroll(CLIENT, game(A), &Secret("original".into()))
        .unwrap();
    let (ticket, _, _) = s.begin_refresh(A, true).unwrap().unwrap();
    s.complete_refresh(A, ticket, Err(Issue::Network)).unwrap();
    assert!(s.view().unwrap().accounts[0].signed_in);
    let (ticket, _, _) = s.begin_refresh(A, true).unwrap().unwrap();
    s.complete_refresh(A, ticket, Err(Issue::Reauthenticate))
        .unwrap();
    assert!(s.view().unwrap().accounts[0].needs_login);
    assert!(s.sessions.is_empty() && vault.0.lock().unwrap().is_empty());
}

#[test]
fn locked_vault_fails_closed_and_logout_can_retry() {
    let (mut s, vault) = state();
    *vault.1.lock().unwrap() = true;
    assert_eq!(
        s.enroll(CLIENT, game(A), &Secret("a".into())),
        Err(Issue::Vault)
    );
    assert!(s.ids().unwrap().is_empty());
    *vault.1.lock().unwrap() = false;
    s.enroll(CLIENT, game(A), &Secret("a".into())).unwrap();
    *vault.1.lock().unwrap() = true;
    assert_eq!(s.logout(A), Err(Issue::Vault));
    assert!(s.view().unwrap().accounts[0].removing);
    assert!(s.sessions.is_empty());
    *vault.1.lock().unwrap() = false;
    s.logout(A).unwrap();
    assert!(s.ids().unwrap().is_empty());
}

#[test]
fn startup_respects_other_selections_logout_and_revocation() {
    let owner = super::store::OWNER;
    let (mut s, vault) = state();
    assert!(!s.restore_owner().unwrap());
    for id in [owner, A] {
        s.enroll(CLIENT, game(id), &Secret("synthetic".into()))
            .unwrap();
    }
    assert!(!s.restore_owner().unwrap());
    assert_eq!(s.active().unwrap().as_deref(), Some(A));
    s.logout(A).unwrap();
    s.sessions.clear();
    assert!(s.restore_owner().unwrap());
    assert!(!s.view().unwrap().accounts[0].signed_in);
    let (job, _, _) = s.begin_refresh(owner, false).unwrap().unwrap();
    assert!(s.begin_refresh(owner, false).unwrap().is_none());
    s.complete_refresh(owner, job, Err(Issue::Network)).unwrap();
    assert!(s.retry_at[owner] <= now() + 20);
    let (job, _, _) = s.begin_refresh(owner, true).unwrap().unwrap();
    s.rotate(owner, job, &Secret("rotated".into())).unwrap();
    s.complete_refresh(owner, job, Err(Issue::Minecraft))
        .unwrap();
    assert!(vault.0.lock().unwrap().values().any(|v| v == "rotated"));
    let (job, _, _) = s.begin_refresh(owner, true).unwrap().unwrap();
    s.complete_refresh(owner, job, Err(Issue::Reauthenticate))
        .unwrap();
    assert!(vault.0.lock().unwrap().is_empty());
    assert!(!s.restore_owner().unwrap());
    s.enroll(CLIENT, game(owner), &Secret("synthetic".into()))
        .unwrap();
    s.logout(owner).unwrap();
    assert!(!s.restore_owner().unwrap());
}

#[test]
fn offline_sessions_require_cached_verified_ownership_and_logout_revokes() {
    let (mut s, vault) = state();
    assert!(s.offline_session().is_err());
    s.enroll(CLIENT, game(A), &Secret("refresh".into()))
        .unwrap();
    s.sessions.clear(); // simulates restarting the launcher with no network
    assert!(!s.view().unwrap().accounts[0].signed_in);
    assert!(s.view().unwrap().accounts[0].offline_ready);
    let (p, _, token) = s.offline_session().unwrap();
    assert_eq!(p.id, A);
    assert_eq!(token.0, "test-game");
    let (ticket, _, _) = s.begin_refresh(A, true).unwrap().unwrap();
    s.complete_refresh(A, ticket, Err(Issue::Ownership))
        .unwrap();
    assert!(s.offline_session().is_err());
    assert!(!s.view().unwrap().accounts[0].offline_ready);
    s.enroll(CLIENT, game(A), &Secret("refresh".into()))
        .unwrap();
    let mut expired = game(B);
    expired.session.expires_at = now().saturating_sub(1);
    s.enroll(CLIENT, expired, &Secret("refresh".into()))
        .unwrap();
    assert!(s.offline_session().is_err());
    s.select(A).unwrap();
    s.logout(A).unwrap();
    assert!(s.offline_session().is_err());
    s.logout_all().unwrap();
    assert!(vault.0.lock().unwrap().is_empty());
}
