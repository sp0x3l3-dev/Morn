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
    pub(super) fn valid(&self, p: &Path) -> Result<bool> {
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
        self.download("Checking file", vec![file])?;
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
        let missing = Mutex::new(Vec::new());
        let job = &self.job;
        parallel(job, label, &files, false, |file, _| {
            if !file.valid(&file.path)? {
                missing.lock().unwrap().push(file.clone());
            }
            Ok(())
        })?;
        let missing = missing.into_inner().unwrap();
        let http = &self.http;
        parallel(job, "Downloading", &missing, true, |file, batch| {
            let parent = file.path.parent().context("Invalid download folder")?;
            fs::create_dir_all(parent)?;
            for attempt in 0..3 {
                job.check()?;
                let mut count = 0;
                let result = (|| -> Result<()> {
                    let mut tmp = NamedTempFile::new_in(parent)?;
                    let mut response = checked(http.get(&file.url).send())?;
                    let mut block = [0u8; 65536];
                    loop {
                        job.check()?;
                        let n = response.read(&mut block)?;
                        if n == 0 {
                            break;
                        }
                        let limit = if file.size > 0 { file.size } else { 2u64 << 30 };
                        ensure!(count + n as u64 <= limit, "File too large");
                        tmp.write_all(&block[..n])?;
                        count += n as u64;
                        batch.bytes.fetch_add(n as u64, Ordering::Relaxed);
                        batch.report(false);
                    }
                    tmp.flush()?;
                    ensure!(
                        file.valid(tmp.path())?,
                        "File verification failed for {}",
                        file.path.file_name().unwrap_or_default().to_string_lossy()
                    );
                    tmp.persist(&file.path)?;
                    Ok(())
                })();
                match result {
                    Ok(()) => return Ok(()),
                    Err(e) => {
                        // Discard the failed attempt from the batch's byte count.
                        batch.bytes.fetch_sub(count, Ordering::Relaxed);
                        job.check()?;
                        if attempt == 2 || e.to_string().starts_with("Rate limited") {
                            return Err(e);
                        }
                        thread::sleep(Duration::from_millis(350 << attempt));
                    }
                }
            }
            bail!("Could not verify the file")
        })
    }
}

fn expected_bytes(files: &[FileSpec]) -> Option<u64> {
    files.iter().try_fold(0u64, |sum, file| {
        if file.size == 0 {
            None
        } else {
            sum.checked_add(file.size)
        }
    })
}

struct Batch<'a> {
    job: &'a Job,
    label: &'a str,
    total: u64,
    downloading: bool,
    expected: Option<u64>,
    started: Instant,
    tick: Mutex<Instant>,
    done: AtomicU64,
    bytes: AtomicU64,
}

impl Batch<'_> {
    fn report(&self, force: bool) {
        let mut last = self.tick.lock().unwrap();
        if !force && last.elapsed().as_millis() < 125 {
            return;
        }
        *last = Instant::now();
        let received = self.bytes.load(Ordering::Relaxed);
        let transfer = self.downloading.then(|| Transfer {
            received,
            expected: self.expected,
            speed: received.saturating_mul(1000) / (1 + self.started.elapsed().as_millis() as u64),
        });
        self.job.progress(
            self.label,
            self.done.load(Ordering::Relaxed),
            self.total,
            transfer,
        );
    }
}

fn parallel(
    job: &Job,
    label: &str,
    files: &[FileSpec],
    downloading: bool,
    operation: impl Fn(&FileSpec, &Batch<'_>) -> Result<()> + Sync,
) -> Result<()> {
    if files.is_empty() {
        return Ok(());
    }
    let batch = Batch {
        job,
        label,
        total: files.len() as u64,
        downloading,
        expected: expected_bytes(files),
        started: Instant::now(),
        tick: Mutex::new(Instant::now()),
        done: AtomicU64::new(0),
        bytes: AtomicU64::new(0),
    };
    let index = AtomicU64::new(0);
    let failure = Mutex::new(None);
    batch.report(true);
    thread::scope(|pool| {
        for _ in 0..8.min(files.len()) {
            pool.spawn(|| {
                while failure.lock().unwrap().is_none() {
                    let Some(file) = files.get(index.fetch_add(1, Ordering::Relaxed) as usize)
                    else {
                        break;
                    };
                    if let Err(error) = job.check().and_then(|()| operation(file, &batch)) {
                        failure.lock().unwrap().get_or_insert(error);
                        break;
                    }
                    batch.done.fetch_add(1, Ordering::Relaxed);
                    batch.report(false);
                }
            });
        }
    });
    if let Some(e) = failure.into_inner().unwrap() {
        return Err(e);
    }
    batch.report(true);
    job.check()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn byte_totals_require_known_sizes_without_overflow() {
        let file = |size| FileSpec {
            url: String::new(),
            path: PathBuf::new(),
            hash: String::new(),
            size,
        };
        assert_eq!(expected_bytes(&[file(10), file(20)]), Some(30));
        assert_eq!(expected_bytes(&[file(10), file(0)]), None);
        assert_eq!(expected_bytes(&[file(u64::MAX), file(1)]), None);
    }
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
