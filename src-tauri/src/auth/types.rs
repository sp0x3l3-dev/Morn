use serde::{Deserialize, Serialize};
use zeroize::ZeroizeOnDrop;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Issue {
    Configuration,
    LockedClient,
    Busy,
    Storage,
    Vault,
    Network,
    Service,
    RateLimited,
    InvalidResponse,
    UnauthorizedClient,
    Scope,
    Denied,
    Expired,
    Reauthenticate,
    NoXbox,
    Child,
    Region,
    Age,
    Suspended,
    Xbox,
    Registration,
    Minecraft,
    Ownership,
    Profile,
    WrongPlayer,
    Browser,
    Cancelled,
}

pub type Result<T> = std::result::Result<T, Issue>;

// Deliberately neither Debug nor Serialize. Never derive those traits for token responses.
#[derive(Deserialize, ZeroizeOnDrop)]
#[serde(transparent)]
pub struct Secret(pub String);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Stage {
    Connecting,
    Waiting,
    XboxLive,
    Xsts,
    Minecraft,
    Ownership,
    Profile,
    Saving,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Texture {
    pub id: String,
    pub url: String,
    pub active: bool,
    pub variant: Option<String>,
    pub alias: Option<String>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub head: Option<String>,
    pub skins: Vec<Texture>,
    pub capes: Vec<Texture>,
}

pub struct Verified {
    pub profile: Profile,
    pub session: GameSession,
}

pub struct GameSession {
    pub access: Secret,
    pub expires_at: u64,
}

impl GameSession {
    pub fn valid_for(&self, seconds: u64) -> bool {
        !self.access.0.is_empty() && self.expires_at > now().saturating_add(seconds)
    }
}

pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn client_id(input: &str) -> Result<String> {
    let value = uuid::Uuid::parse_str(input.trim()).map_err(|_| Issue::Configuration)?;
    if value.is_nil() || value.is_max() {
        return Err(Issue::Configuration);
    }
    Ok(value.hyphenated().to_string())
}
