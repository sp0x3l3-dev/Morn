use super::*;
use media::{MediaChecks, Stamp};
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
        const HEX: &[u8; 16] = b"0123456789abcdef";
        let bytes = h.finalize();
        let mut hex = String::with_capacity(2 * bytes.len());
        for byte in bytes {
            hex.push(HEX[usize::from(byte >> 4)] as char);
            hex.push(HEX[usize::from(byte & 15)] as char);
        }
        Ok(hex)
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
    pub(super) media: bool,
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
            media: false,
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
        self.check_local(p, None)
    }
    fn check_local(&self, p: &Path, checks: Option<&MediaChecks>) -> Result<bool> {
        let meta = match p.symlink_metadata() {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(false),
            result => result?,
        };
        ensure!(meta.is_file(), "Expected a regular file at {}", p.display());
        if self.size != 0 && meta.len() != self.size {
            return Ok(false);
        }
        let entry = checks
            .filter(|_| self.media && self.size > 0)
            .and_then(|cache| Some((cache, Stamp::read(&meta)?)));
        if let Some((cache, stamp)) = &entry {
            if cache.matches(self, stamp) {
                return Ok(true);
            }
        }
        let valid = digest(p, self.hash.len())? == self.hash;
        if let Some((cache, stamp)) = entry.filter(|_| valid) {
            cache.remember(self, stamp);
        }
        Ok(valid)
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
            " (https://github.com/sp0x3l3-dev/Morn)"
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
    // Local operations and cache hits never construct a network client.
    // A cloned reqwest handle shares the connection pool for the same proxy.
    pub(super) fn http(&self) -> Result<Client> {
        let work = self.app.state::<Work>();
        let mut current = work
            .network
            .lock()
            .map_err(|_| anyhow!("Network client unavailable"))?;
        if let Some((proxy, client)) = current.as_ref() {
            if proxy == &self.config.proxy {
                return Ok(client.clone());
            }
        }
        let next = client(&self.config.proxy)?;
        *current = Some((self.config.proxy.clone(), next.clone()));
        Ok(next)
    }

    pub fn get(&self, url: &str, ttl: i64) -> Result<Vec<u8>> {
        let cache: Option<(i64, Vec<u8>)> = self
            .db
            .query_row(
                "SELECT stamp,bytes FROM web_cache WHERE url=?1",
                [url],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if self.offline {
            return cache
                .map(|(_, bytes)| bytes)
                .context("Offline metadata missing. Prepare this instance while connected first.");
        }
        let fallback = match cache {
            Some((stamp, bytes)) if now() - stamp < ttl => return Ok(bytes),
            other => other,
        };
        let res = self
            .http()?
            .get(url)
            .timeout(Duration::from_secs(22))
            .send();
        if res.is_err() || res.as_ref().is_ok_and(|r| r.status().is_server_error()) {
            if let Some((_, v)) = fallback {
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
        let files = unique_files(files)?;
        let work = self.app.state::<Work>();
        let checks = &work.media;
        let missing = Mutex::new(Vec::new());
        let job = &self.job;
        parallel(job, label, &files, false, |file, _| {
            if !file.check_local(&file.path, Some(checks))? {
                missing.lock().unwrap().push(file.clone());
            }
            Ok(())
        })?;
        let missing = missing.into_inner().unwrap();
        if missing.is_empty() {
            return job.check();
        }
        ensure!(!self.offline, "Offline game files are missing or damaged. Prepare this instance while connected first.");
        let http = self.http()?;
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
                    let installed = tmp.persist(&file.path)?;
                    if file.media && file.size != 0 {
                        if let Some(stamp) = installed.metadata().ok().and_then(|m| Stamp::read(&m))
                        {
                            checks.remember(file, stamp);
                        }
                    }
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

fn unique_files(files: Vec<FileSpec>) -> Result<Vec<FileSpec>> {
    use std::collections::{hash_map::Entry, HashMap};
    // Keep only the path in the lookup table, not a second copy of every URL and digest.
    let mut seen = HashMap::with_capacity(files.len());
    let mut unique: Vec<FileSpec> = Vec::with_capacity(files.len());
    for file in files {
        match seen.entry(file.path.clone()) {
            Entry::Occupied(entry) => {
                let prior: &FileSpec = &unique[*entry.get()];
                ensure!(
                    prior.hash == file.hash,
                    "Conflicting downloads for {}",
                    file.path.display()
                );
            }
            Entry::Vacant(entry) => {
                entry.insert(unique.len());
                unique.push(file);
            }
        }
    }
    Ok(unique)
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
    if let [file] = files {
        job.check()?;
        operation(file, &batch)?;
        batch.done.store(1, Ordering::Relaxed);
        batch.report(true);
        return job.check();
    }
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
            media: false,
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

    #[test]
    fn file_queue_deduplicates_but_rejects_different_hashes() {
        let a = FileSpec::new("https://example.org/a", "a".into(), &"a".repeat(40), 3).unwrap();
        let mut b = a.clone();
        assert_eq!(unique_files(vec![a.clone(), b.clone()]).unwrap().len(), 1);
        b.hash = "b".repeat(40);
        assert!(unique_files(vec![a, b]).is_err());
    }

    #[test]
    fn repeat_checks_require_the_same_media_and_full_verification_on_change() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let p = dir.path().join("object");
        let cache = MediaChecks::default();
        let mut file = FileSpec::new(
            "https://resources.download.minecraft.net/a",
            p.clone(),
            "a9993e364706816aba3e25717850c26c9cd0d89d",
            3,
        )?;
        assert!(!file.check_local(&p, Some(&cache))?);
        fs::write(&p, b"abc")?;
        let modified = UNIX_EPOCH + Duration::new(1_700_000_000, 500_000_000);
        fs::File::options()
            .write(true)
            .open(&p)?
            .set_modified(modified)?;
        assert!(file.check_local(&p, Some(&cache))?);
        if let Some(stamp) = Stamp::read(&p.metadata()?) {
            assert!(!cache.matches(&file, &stamp));
            file.media = true;
            assert!(file.check_local(&p, Some(&cache))?);
            assert!(cache.matches(&file, &stamp));
            let mut other = file.clone();
            other.hash = "0".repeat(40);
            assert!(!other.check_local(&p, Some(&cache))?);
            cache.clear();
            assert!(!cache.matches(&file, &stamp));
            assert!(file.check_local(&p, Some(&cache))?);
        }
        fs::write(&p, b"abd")?;
        fs::File::options()
            .write(true)
            .open(&p)?
            .set_modified(modified + Duration::from_secs(3))?;
        assert!(!file.check_local(&p, Some(&cache))?);
        fs::write(&p, b"longer")?;
        assert!(!file.check_local(&p, Some(&cache))?);
        fs::remove_file(&p)?;
        assert!(!file.check_local(&p, Some(&cache))?);
        Ok(())
    }
    #[test]
    fn verified_media_recheck() -> Result<()> {
        // Optional timing run on warm filesystem pages. No network or game data needed.
        let timed = std::env::var_os("MORN_BENCH_INDEX").is_some();
        let cache = MediaChecks::default();
        let dir = tempfile::tempdir()?;
        let bytes = vec![17u8; 128 * 1024];
        let hash = format!("{:x}", sha1::Sha1::digest(&bytes));
        let mut files = Vec::new();
        for n in 0..if timed { 512 } else { 2 } {
            let path = dir.path().join(n.to_string());
            fs::write(&path, &bytes)?;
            let mut spec = FileSpec::new(
                "https://resources.download.minecraft.net/example",
                path,
                &hash,
                bytes.len() as u64,
            )?;
            spec.media = true;
            files.push(spec);
        }
        let mut full = vec![];
        let mut warm = vec![];
        for _ in 0..if timed { 9 } else { 1 } {
            cache.clear();
            for samples in [&mut full, &mut warm] {
                let start = Instant::now();
                thread::scope(|pool| {
                    for entries in files.chunks(files.len().div_ceil(8)) {
                        let checks = &cache;
                        pool.spawn(move || {
                            for file in entries {
                                assert!(file.check_local(&file.path, Some(checks)).unwrap());
                            }
                        });
                    }
                });
                samples.push(start.elapsed().as_micros());
            }
        }
        if timed {
            full.sort_unstable();
            warm.sort_unstable();
            println!(
                "64 MiB, 512 media checks with 8 workers, 9 runs, median full {} us, cached {} us",
                full[4], warm[4]
            );
        }
        Ok(())
    }
}
