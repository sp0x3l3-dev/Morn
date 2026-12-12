use super::{skin, types::*};
use reqwest::{redirect::Policy, Client, RequestBuilder};
use serde::{de::DeserializeOwned, Deserialize};
use serde_json::json;
use std::time::Duration;
use zeroize::Zeroizing;

const DEVICE: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode";
const TOKEN: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const SCOPES: &str = "XboxLive.signin offline_access";
const XBOX: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const LOGIN: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const ENTITLEMENTS: &str = "https://api.minecraftservices.com/entitlements/mcstore";
const PROFILE: &str = "https://api.minecraftservices.com/minecraft/profile";
const LIMIT: usize = 512 * 1024;

pub struct Api {
    http: Client,
    #[cfg(test)]
    pub script: Option<std::sync::Mutex<super::tests::Script>>,
}

pub struct Response {
    pub status: u16,
    pub bytes: Zeroizing<Vec<u8>>,
}

impl Response {
    fn parse<T: DeserializeOwned>(&self) -> Result<T> {
        serde_json::from_slice(&self.bytes).map_err(|_| Issue::InvalidResponse)
    }

    fn success(&self) -> bool {
        (200..300).contains(&self.status)
    }

    fn checked(&self, failure: Issue) -> Result<()> {
        match self.status {
            200..=299 => Ok(()),
            429 => Err(Issue::RateLimited),
            500..=599 => Err(Issue::Service),
            _ => Err(failure),
        }
    }

    fn oauth_failure(&self) -> Issue {
        if self.status == 429 {
            return Issue::RateLimited;
        }
        if self.status >= 500 {
            return Issue::Service;
        }
        let error = self.parse::<ServiceError>().unwrap_or_default();
        match error.error.as_str() {
            "invalid_client" | "unauthorized_client" | "invalid_request" => {
                Issue::UnauthorizedClient
            }
            "access_denied" | "authorization_declined" => Issue::Denied,
            "expired_token" | "code_expired" | "bad_verification_code" => Issue::Expired,
            "invalid_scope" => Issue::Scope,
            "invalid_grant" | "interaction_required" | "login_required" | "consent_required" => {
                Issue::Reauthenticate
            }
            _ => Issue::Service,
        }
    }
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct ServiceError {
    error: String,
    #[serde(rename = "XErr")]
    xerr: Option<u64>,
    #[serde(rename = "errorMessage")]
    error_message: String,
    message: String,
}

#[derive(Deserialize)]
pub struct Device {
    pub device_code: Secret,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: Option<u64>,
}

#[derive(Deserialize)]
pub struct Tokens {
    pub access_token: Secret,
    pub refresh_token: Option<Secret>,
}

pub enum Poll {
    Pending,
    SlowDown,
    Granted(Tokens),
}

#[derive(Deserialize)]
struct XboxTicket {
    #[serde(rename = "Token")]
    token: Secret,
    #[serde(rename = "DisplayClaims")]
    claims: Claims,
}
#[derive(Deserialize)]
struct Claims {
    xui: Vec<User>,
}
#[derive(Deserialize)]
struct User {
    uhs: String,
}

#[derive(Deserialize)]
struct GameToken {
    access_token: Secret,
    expires_in: u64,
}

#[derive(Deserialize)]
struct Entitlements {
    items: Vec<Item>,
}
#[derive(Deserialize)]
struct Item {
    name: String,
}

#[derive(Deserialize)]
struct GameProfile {
    id: String,
    name: String,
    #[serde(default)]
    skins: Vec<skin::ServiceTexture>,
    #[serde(default)]
    capes: Vec<skin::ServiceTexture>,
}

pub fn microsoft_url(raw: &str) -> bool {
    matches!(
        raw.trim_end_matches('/'),
        "https://microsoft.com/devicelogin"
            | "https://www.microsoft.com/devicelogin"
            | "https://aka.ms/devicelogin"
            | "https://www.microsoft.com/link"
            | "https://microsoft.com/link"
            | "https://login.microsoftonline.com/common/oauth2/deviceauth"
    )
}

fn xbox_error(response: &Response) -> Issue {
    let body = response.parse::<ServiceError>().unwrap_or_default();
    match body.xerr {
        Some(2148916227) => Issue::Suspended,
        Some(2148916233) => Issue::NoXbox,
        Some(2148916235) => Issue::Region,
        Some(2148916236 | 2148916237) => Issue::Age,
        Some(2148916238) => Issue::Child,
        _ => Issue::Xbox,
    }
}

fn minecraft_error(response: &Response) -> Issue {
    let body = response.parse::<ServiceError>().unwrap_or_default();
    if response.status == 403
        && [&body.error, &body.error_message, &body.message]
            .iter()
            .any(|v| v.to_ascii_lowercase().contains("invalid app registration"))
    {
        return Issue::Registration;
    }
    match response.status {
        401 => Issue::Reauthenticate,
        _ => Issue::Minecraft,
    }
}

impl Api {
    pub fn new() -> Result<Self> {
        let http = Client::builder()
            .user_agent(concat!(
                "Morn/",
                env!("CARGO_PKG_VERSION"),
                " (Java Edition desktop launcher)"
            ))
            .redirect(Policy::none())
            .https_only(true)
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(20))
            .build()
            .map_err(|_| Issue::Network)?;
        Ok(Self {
            http,
            #[cfg(test)]
            script: None,
        })
    }

    async fn send(&self, builder: RequestBuilder) -> Result<Response> {
        let request = builder.build().map_err(|_| Issue::InvalidResponse)?;
        #[cfg(test)]
        if let Some(script) = &self.script {
            return script.lock().unwrap().reply(request);
        }
        let mut incoming = self
            .http
            .execute(request)
            .await
            .map_err(|_| Issue::Network)?;
        let mut bytes = Zeroizing::new(Vec::new());
        while let Some(chunk) = incoming.chunk().await.map_err(|_| Issue::Network)? {
            if bytes.len() + chunk.len() > LIMIT {
                return Err(Issue::InvalidResponse);
            }
            bytes.extend_from_slice(&chunk);
        }
        Ok(Response {
            status: incoming.status().as_u16(),
            bytes,
        })
    }

    pub async fn device(&self, client: &str) -> Result<Device> {
        let response = self
            .send(
                self.http
                    .post(DEVICE)
                    .form(&[("client_id", client), ("scope", SCOPES)]),
            )
            .await?;
        if !response.success() {
            return Err(response.oauth_failure());
        }
        let device: Device = response.parse()?;
        if !microsoft_url(&device.verification_uri)
            || !(1..=3600).contains(&device.expires_in)
            || device.device_code.0.is_empty()
            || !(4..=24).contains(&device.user_code.len())
            || !device
                .user_code
                .bytes()
                .all(|ch| ch.is_ascii_alphanumeric() || ch == b'-')
        {
            return Err(Issue::InvalidResponse);
        }
        Ok(device)
    }

    pub async fn poll(&self, client: &str, code: &Secret) -> Result<Poll> {
        let response = self
            .send(self.http.post(TOKEN).form(&[
                ("client_id", client),
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
                ("device_code", code.0.as_str()),
            ]))
            .await?;
        if response.success() {
            let tokens: Tokens = response.parse()?;
            if tokens.access_token.0.is_empty()
                || tokens.refresh_token.as_ref().is_none_or(|s| s.0.is_empty())
            {
                return Err(Issue::Scope);
            }
            return Ok(Poll::Granted(tokens));
        }
        if response.status == 400 {
            match response
                .parse::<ServiceError>()
                .unwrap_or_default()
                .error
                .as_str()
            {
                "authorization_pending" => return Ok(Poll::Pending),
                "slow_down" => return Ok(Poll::SlowDown),
                _ => {}
            }
        }
        Err(response.oauth_failure())
    }

    pub async fn refresh(&self, client: &str, previous: Secret) -> Result<Tokens> {
        let response = self
            .send(self.http.post(TOKEN).form(&[
                ("client_id", client),
                ("grant_type", "refresh_token"),
                ("refresh_token", previous.0.as_str()),
                ("scope", SCOPES),
            ]))
            .await?;
        if !response.success() {
            return Err(response.oauth_failure());
        }
        let mut next: Tokens = response.parse()?;
        if next.access_token.0.is_empty()
            || next.refresh_token.as_ref().is_some_and(|s| s.0.is_empty())
        {
            return Err(Issue::InvalidResponse);
        }
        if next.refresh_token.is_none() {
            next.refresh_token = Some(previous);
        }
        Ok(next)
    }

    async fn exchange_xbox(&self, url: &str, payload: serde_json::Value) -> Result<XboxTicket> {
        let request = self
            .http
            .post(url)
            .header("x-xbl-contract-version", "1")
            .header("Accept", "application/json")
            .json(&payload);
        drop(payload);
        let result = self.send(request).await?;
        if !result.success() {
            result.checked(xbox_error(&result))?;
        }
        let ticket: XboxTicket = result.parse()?;
        if ticket.token.0.is_empty() || ticket.claims.xui.first().is_none_or(|u| u.uhs.is_empty()) {
            return Err(Issue::InvalidResponse);
        }
        Ok(ticket)
    }

    pub async fn verify<F>(&self, microsoft: &Secret, progress: F) -> Result<Verified>
    where
        F: Fn(Stage),
    {
        progress(Stage::XboxLive);
        let user = self
            .exchange_xbox(
                XBOX,
                json!({
                    "Properties": {
                        "AuthMethod": "RPS", "SiteName": "user.auth.xboxlive.com",
                        "RpsTicket": format!("d={}", microsoft.0)
                    },
                    "RelyingParty": "http://auth.xboxlive.com", "TokenType":"JWT"
                }),
            )
            .await?;
        progress(Stage::Xsts);
        let security = self
            .exchange_xbox(
                XSTS,
                json!({
                    "Properties": { "SandboxId": "RETAIL", "UserTokens": [user.token.0] },
                    "RelyingParty": "rp://api.minecraftservices.com/", "TokenType": "JWT"
                }),
            )
            .await?;
        let uhs = &security.claims.xui[0].uhs;
        if user.claims.xui[0].uhs != *uhs {
            return Err(Issue::WrongPlayer);
        }

        progress(Stage::Minecraft);
        let response = self
            .send(self.http.post(LOGIN).json(&json!({
                "identityToken": format!("XBL3.0 x={uhs};{}", security.token.0)
            })))
            .await?;
        if !response.success() {
            response.checked(minecraft_error(&response))?;
        }
        let token: GameToken = response.parse()?;
        if token.access_token.0.is_empty() || token.expires_in == 0 {
            return Err(Issue::InvalidResponse);
        }
        let session = GameSession {
            access: token.access_token,
            expires_at: now().saturating_add(token.expires_in),
        };

        progress(Stage::Ownership);
        let owned = self
            .send(self.http.get(ENTITLEMENTS).bearer_auth(&session.access.0))
            .await?;
        if !owned.success() {
            owned.checked(minecraft_error(&owned))?;
        }
        let licenses: Entitlements = owned.parse()?;
        if !licenses
            .items
            .iter()
            .any(|i| matches!(i.name.as_str(), "game_minecraft" | "product_minecraft"))
        {
            return Err(Issue::Ownership);
        }

        progress(Stage::Profile);
        let response = self
            .send(self.http.get(PROFILE).bearer_auth(&session.access.0))
            .await?;
        if response.status == 404 {
            return Err(Issue::Profile);
        }
        if !response.success() {
            response.checked(minecraft_error(&response))?;
        }
        let source: GameProfile = response.parse()?;
        let uuid = uuid::Uuid::parse_str(&source.id).map_err(|_| Issue::InvalidResponse)?;
        if uuid.is_nil() || source.name.trim().is_empty() || source.name.len() > 64 {
            return Err(Issue::InvalidResponse);
        }
        let skins = skin::textures(source.skins);
        let head = if let Some(skin) = skins.iter().find(|s| s.active) {
            self.send(self.http.get(&skin.url).timeout(Duration::from_secs(5)))
                .await
                .ok()
                .filter(|r| r.success())
                .and_then(|r| skin::head(&r.bytes).ok())
        } else {
            None
        };
        let profile = Profile {
            id: uuid.simple().to_string(),
            name: source.name,
            head,
            skins,
            capes: skin::textures(source.capes),
        };
        Ok(Verified { profile, session })
    }
}
