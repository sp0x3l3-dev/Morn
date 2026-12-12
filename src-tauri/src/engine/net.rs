use super::*;
use reqwest::blocking::{Client, Response};
use sha1::Digest;
use std::{
    io::{Read, Write},
    sync::atomic::{AtomicU64, Ordering},
    thread,
    time::{Duration, Instant},
};
use tempfile::NamedTempFile;

pub fn digest(path: &Path, len: usize) -> Result<String> {
    fn read<D: Digest + Default>(p: &Path) -> Result<String> {
        let mut f = fs::File::open(p)?;
        let mut buf = [0u8; 65536];
        let mut h = D::default();
        loop {
            let n = f.read(&mut buf)?;
            if n == 0 {
                break;
            }
            h.update(&buf[..n])
        }
        Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
    }
    match len {
        40 => read::<sha1::Sha1>(path),
        64 => read::<sha2::Sha256>(path),
        128 => read::<sha2::Sha512>(path),
        _ => bail!("Unsupported download hash"),
    }
}

#[derive(Clone)]
pub struct FileSpec {
    pub url: String,
    pub path: PathBuf,
    pub hash: String,
    pub size: u64,
}
impl FileSpec {
    pub fn new(url: &str, path: PathBuf, hash: &str, size: u64) -> Result<Self> {
        ensure!(
            url.starts_with("https://")
                && [40, 64, 128].contains(&hash.len())
                && hash.bytes().all(|b| b.is_ascii_hexdigit()),
            "Missing or invalid secure download metadata for {}",
            path.file_name().unwrap_or_default().to_string_lossy()
        );
        Ok(Self {
            url: url.into(),
            path,
            hash: hash.to_ascii_lowercase(),
            size,
        })
    }
    pub fn moj(obj: &Value, path: PathBuf) -> Result<Self> {
        Self::new(
            string(obj, "url")?,
            path,
            string(obj, "sha1")?,
            obj["size"].as_u64().unwrap_or_default(),
        )
    }
    fn valid(&self, p: &Path) -> Result<bool> {
        if !p.is_file() || self.size != 0 && p.metadata()?.len() != self.size {
            return Ok(false);
        }
        Ok(digest(p, self.hash.len())? == self.hash)
    }
}

pub fn client(proxy: &str) -> Result<Client> {
    let mut b = Client::builder()
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(240))
        .https_only(true)
        .redirect(reqwest::redirect::Policy::limited(6))
        .user_agent(concat!(
            "Morn/",
            env!("CARGO_PKG_VERSION"),
            " (Java Edition desktop launcher)"
        ));
    if !proxy.is_empty() {
        b = b.proxy(reqwest::Proxy::all(proxy).map_err(|_| anyhow!("Invalid proxy address"))?)
    }
    Ok(b.build()?)
}

pub fn checked(res: reqwest::Result<Response>) -> Result<Response> {
    let response = res.map_err(|e| {
        if e.is_timeout() {
            anyhow!("The request timed out. Check your connection or proxy.")
        } else {
            anyhow!("Could not reach the service. Check your network and proxy.")
        }
    })?;
    let s = response.status();
    if s.as_u16() == 429 {
        bail!(
            "Rate limited. Wait {} seconds and retry.",
            response
                .headers()
                .get("retry-after")
                .or(response.headers().get("x-ratelimit-reset"))
                .and_then(|v| v.to_str().ok())
                .unwrap_or("60")
        )
    }
    ensure!(
        s.is_success(),
        "The service returned {s} from {}.",
        response.url().host_str().unwrap_or("upstream")
    );
    Ok(response)
}
pub fn data(mut r: impl Read, max: u64) -> Result<Vec<u8>> {
    let mut bytes = vec![];
    r.by_ref().take(max + 1).read_to_end(&mut bytes)?;
    ensure!(bytes.len() as u64 <= max, "File exceeds its size limit");
    Ok(bytes)
}
impl Context {
    pub fn get(&self, url: &str, ttl: i64) -> Result<Vec<u8>> {
        let cache: Option<(i64, Vec<u8>)> = self
            .db
            .query_row(
                "SELECT stamp,bytes FROM web_cache WHERE url=?1",
                [url],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if let Some((stamp, bytes)) = &cache {
            if now() - stamp < ttl {
                return Ok(bytes.clone());
            }
        }
        let res = self.http.get(url).timeout(Duration::from_secs(22)).send();
        if res.is_err() || res.as_ref().is_ok_and(|r| r.status().is_server_error()) {
            if let Some((_, v)) = cache {
                return Ok(v);
            }
        }
        let bytes = data(checked(res)?, 32 << 20)?;
        if ttl > 0 {
            self.db.execute(
                "INSERT OR REPLACE INTO web_cache VALUES (?1,?2,?3)",
                params![url, now(), bytes],
            )?;
            self.db.execute("DELETE FROM web_cache WHERE stamp < ?1 OR url IN (SELECT url FROM web_cache ORDER BY stamp DESC LIMIT -1 OFFSET 150)",[now()-604800])?;
        }
        Ok(bytes)
    }
    pub fn json(&self, url: &str, ttl: i64) -> Result<Value> {
        serde_json::from_slice(&self.get(url, ttl)?)
            .context("The service did not return readable metadata")
    }
    pub fn one(&self, file: FileSpec) -> Result<PathBuf> {
        let p = file.path.clone();
        self.download("Downloading", vec![file])?;
        Ok(p)
    }
    pub fn download(&self, label: &str, files: Vec<FileSpec>) -> Result<()> {
        let mut paths = std::collections::HashMap::new();
        for f in files {
            if let Some(old) = paths.insert(f.path.clone(), f.clone()) {
                ensure!(
                    old.hash == f.hash,
                    "Conflicting downloads for {}",
                    f.path.display()
                )
            }
        }
        if paths.is_empty() {
            return Ok(());
        }
        let files: Vec<_> = paths.into_values().collect();
        let index = AtomicU64::new(0);
        let done = AtomicU64::new(0);
        let bytes = AtomicU64::new(0);
        let total = files.len() as u64;
        let job = &self.job;
        let http = &self.http;
        let started = Instant::now();
        let tick = Mutex::new(Instant::now());
        let failure = Mutex::new(None);
        job.progress(label, 0, total, 0);
        let report = || {
            let mut time = tick.lock().unwrap();
            let complete = done.load(Ordering::Relaxed);
            if time.elapsed().as_millis() >= 125 || complete == total {
                *time = Instant::now();
                job.progress(
                    label,
                    complete,
                    total,
                    bytes.load(Ordering::Relaxed) * 1000
                        / (1 + started.elapsed().as_millis() as u64),
                );
            }
        };
        thread::scope(|pool| {
            for _ in 0..8.min(total) {
                pool.spawn(|| {
                    while failure.lock().unwrap().is_none() {
                        let Some(f) = files.get(index.fetch_add(1, Ordering::Relaxed) as usize)
                        else {
                            break;
                        };
                        let result = (|| -> Result<()> {
                            job.check()?;
                            if f.valid(&f.path)? {
                                return Ok(());
                            }
                            let parent = f.path.parent().context("Invalid download folder")?;
                            fs::create_dir_all(parent)?;
                            for attempt in 0..3 {
                                job.check()?;
                                let result = (|| -> Result<()> {
                                    let mut tmp = NamedTempFile::new_in(parent)?;
                                    let mut response = checked(http.get(&f.url).send())?;
                                    let mut block = [0u8; 65536];
                                    let mut count = 0;
                                    loop {
                                        job.check()?;
                                        let n = response.read(&mut block)?;
                                        if n == 0 {
                                            break;
                                        }
                                        count += n as u64;
                                        ensure!(
                                            count <= if f.size > 0 { f.size } else { 2u64 << 30 },
                                            "File too large"
                                        );
                                        tmp.write_all(&block[..n])?;
                                        bytes.fetch_add(n as u64, Ordering::Relaxed);
                                        report();
                                    }
                                    tmp.flush()?;
                                    ensure!(
                                        f.valid(tmp.path())?,
                                        "File verification failed for {}",
                                        f.path.file_name().unwrap_or_default().to_string_lossy()
                                    );
                                    tmp.persist(&f.path)?;
                                    Ok(())
                                })();
                                match result {
                                    Ok(()) => return Ok(()),
                                    Err(e)
                                        if attempt == 2
                                            || e.to_string().starts_with("Rate limited") =>
                                    {
                                        return Err(e)
                                    }
                                    Err(_) => thread::sleep(Duration::from_millis(350 << attempt)),
                                }
                            }
                            bail!("Could not verify the file")
                        })();
                        if let Err(e) = result {
                            *failure.lock().unwrap() = Some(e);
                            break;
                        }
                        done.fetch_add(1, Ordering::Relaxed);
                        report();
                    }
                });
            }
        });
        if let Some(e) = failure.into_inner().unwrap() {
            return Err(e);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn verify_known_bytes_and_corruption() {
        let mut tmp = NamedTempFile::new().unwrap();
        tmp.write_all(b"abc").unwrap();
        let spec = FileSpec::new(
            "https://example.org",
            tmp.path().into(),
            "a9993e364706816aba3e25717850c26c9cd0d89d",
            3,
        )
        .unwrap();
        assert!(spec.valid(tmp.path()).unwrap());
        tmp.write_all(b"d").unwrap();
        assert!(!spec.valid(tmp.path()).unwrap());
        assert!(FileSpec::new("http://example.org", tmp.path().into(), &spec.hash, 3).is_err())
    }
}
