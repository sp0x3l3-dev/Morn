use super::types::{Issue, Result, Secret};

pub trait Vault: Send {
    fn get(&self, key: &str) -> Result<Secret>;
    fn put(&self, key: &str, secret: &Secret) -> Result<()>;
    fn remove(&self, key: &str) -> Result<()>;
}

pub struct SystemVault;

#[cfg(any(target_os = "macos", target_os = "linux"))]
mod keychain {
    use super::*;
    use keyring::{Entry, Error};

    fn entry(key: &str) -> Result<Entry> {
        Entry::new("app.morn.launcher.microsoft", key).map_err(|_| Issue::Vault)
    }

    impl Vault for SystemVault {
        fn get(&self, key: &str) -> Result<Secret> {
            match entry(key)?.get_secret() {
                Ok(bytes) => String::from_utf8(bytes)
                    .map(Secret)
                    .map_err(|_| Issue::Vault),
                Err(Error::NoEntry) => Err(Issue::Reauthenticate),
                Err(_) => Err(Issue::Vault),
            }
        }
        fn put(&self, key: &str, secret: &Secret) -> Result<()> {
            entry(key)?
                .set_secret(secret.0.as_bytes())
                .map_err(|_| Issue::Vault)
        }
        fn remove(&self, key: &str) -> Result<()> {
            match entry(key)?.delete_credential() {
                Ok(()) | Err(Error::NoEntry) => Ok(()),
                Err(_) => Err(Issue::Vault),
            }
        }
    }
}

#[cfg(target_os = "windows")]
mod credential_manager {
    use super::*;
    use std::{ptr, slice};
    use windows_sys::Win32::{Foundation::ERROR_NOT_FOUND, Security::Credentials::*};
    use zeroize::Zeroize;

    fn target(key: &str) -> Vec<u16> {
        format!("Morn:Microsoft:{key}")
            .encode_utf16()
            .chain([0])
            .collect()
    }

    fn missing() -> bool {
        std::io::Error::last_os_error().raw_os_error() == Some(ERROR_NOT_FOUND as i32)
    }

    impl Vault for SystemVault {
        fn get(&self, key: &str) -> Result<Secret> {
            let name = target(key);
            let mut item = ptr::null_mut();
            // SAFETY: the terminated UTF-16 name and writable result pointer live through the call.
            if unsafe { CredReadW(name.as_ptr(), CRED_TYPE_GENERIC, 0, &mut item) } == 0 {
                return Err(if missing() {
                    Issue::Reauthenticate
                } else {
                    Issue::Vault
                });
            }
            if item.is_null() {
                return Err(Issue::Vault);
            }
            // SAFETY: CredReadW owns the buffer until CredFree. Copy only the returned byte count.
            unsafe {
                let length = (*item).CredentialBlobSize as usize;
                let blob = (*item).CredentialBlob;
                let value = if !blob.is_null()
                    && (1..=CRED_MAX_CREDENTIAL_BLOB_SIZE as usize).contains(&length)
                {
                    let bytes = slice::from_raw_parts_mut(blob, length);
                    let value = std::str::from_utf8(bytes)
                        .map(|s| Secret(s.to_owned()))
                        .map_err(|_| Issue::Vault);
                    bytes.zeroize();
                    value
                } else {
                    Err(Issue::Vault)
                };
                CredFree(item.cast());
                value
            }
        }

        fn put(&self, key: &str, secret: &Secret) -> Result<()> {
            if secret.0.is_empty() || secret.0.len() > CRED_MAX_CREDENTIAL_BLOB_SIZE as usize {
                return Err(Issue::Vault);
            }
            let mut name = target(key);
            let mut user = key.encode_utf16().chain([0]).collect::<Vec<_>>();
            let data = CREDENTIALW {
                Type: CRED_TYPE_GENERIC,
                TargetName: name.as_mut_ptr(),
                UserName: user.as_mut_ptr(),
                CredentialBlobSize: secret.0.len() as u32,
                CredentialBlob: secret.0.as_ptr().cast_mut(),
                Persist: CRED_PERSIST_LOCAL_MACHINE,
                ..Default::default()
            };
            // SAFETY: CredWriteW reads these buffers synchronously. Their owners outlive the call.
            if unsafe { CredWriteW(&data, 0) } == 0 {
                return Err(Issue::Vault);
            }
            Ok(())
        }

        fn remove(&self, key: &str) -> Result<()> {
            let name = target(key);
            // SAFETY: name is terminated and lives through the call.
            if unsafe { CredDeleteW(name.as_ptr(), CRED_TYPE_GENERIC, 0) } != 0 || missing() {
                Ok(())
            } else {
                Err(Issue::Vault)
            }
        }
    }
}
