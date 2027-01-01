// A launch has one identity from the wait queue through Java exit. Preparation
// labels and the currently selected instance can both change in the meantime.
use super::*;
use tokio::sync::Notify;

#[derive(Default)]
pub(super) struct Slot(Mutex<Option<Arc<Launch>>>);

struct Launch {
    instance: String,
    key: String,
    stop: Arc<AtomicBool>,
    cancelled: Notify,
}

pub(super) struct Lease<'a> {
    slot: &'a Slot,
    launch: Arc<Launch>,
}

impl Slot {
    pub(super) fn begin(
        &self,
        instance: &str,
        key: &str,
        stop: Arc<AtomicBool>,
    ) -> Result<Lease<'_>, String> {
        let mut slot = self.0.lock().unwrap();
        if slot.is_some() {
            return Err("Minecraft is already starting or running.".into());
        }
        let launch = Arc::new(Launch {
            instance: instance.into(),
            key: key.into(),
            stop,
            cancelled: Notify::new(),
        });
        *slot = Some(launch.clone());
        Ok(Lease { slot: self, launch })
    }

    pub(super) fn status(&self) -> Option<Value> {
        let slot = self.0.lock().unwrap();
        let launch = slot.as_ref()?;
        Some(json!({
            "instance":launch.instance, "key":launch.key,
            "stopping":launch.stop.load(Ordering::Relaxed)
        }))
    }

    pub(super) fn stop(&self, key: &str) -> Result<(), String> {
        let slot = self.0.lock().unwrap();
        let launch = slot
            .as_ref()
            .filter(|g| g.key == key)
            .ok_or("This Minecraft session has ended.")?;
        launch.stop.store(true, Ordering::Relaxed);
        launch.cancelled.notify_one();
        Ok(())
    }
}

impl Lease<'_> {
    pub(super) async fn cancelled(&self) {
        self.launch.cancelled.notified().await;
    }
}

impl Drop for Lease<'_> {
    fn drop(&mut self) {
        self.slot.0.lock().unwrap().take();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_launch_cannot_replace_the_game_or_reuse_its_stop_button() {
        let slot = Slot::default();
        let first = slot.begin("a", "first", Arc::default()).unwrap();
        assert!(slot.begin("b", "second", Arc::default()).is_err());
        assert!(slot.begin("a", "again", Arc::default()).is_err());
        assert!(slot.stop("backup-job").is_err());
        drop(first);
        let next = slot.begin("a", "next", Arc::default()).unwrap();
        assert!(slot.stop("first").is_err());
        assert!(!next.launch.stop.load(Ordering::Relaxed));
        assert_eq!(slot.status().unwrap()["instance"], "a");
        assert_eq!(next.launch.key, "next");
        assert_eq!(next.launch.instance, "a");
        drop(next);
        assert!(slot.0.lock().unwrap().is_none());
    }

    #[tokio::test]
    async fn a_queued_cancel_wakes_without_taking_the_backup_gate() {
        let slot = Slot::default();
        let held = tokio::sync::Mutex::new(());
        let _guard = held.lock().await;
        let pending = slot.begin("a", "pending", Arc::default()).unwrap();
        slot.stop("pending").unwrap();
        assert!(pending.launch.stop.load(Ordering::Relaxed));
        assert_eq!(slot.status().unwrap()["stopping"], true);
        tokio::select! {
            _ = pending.cancelled() => (),
            _ = held.lock() => panic!("backup gate was acquired"),
            _ = tokio::time::sleep(Duration::from_secs(1)) => panic!("queued cancel timed out"),
        }
    }
}
