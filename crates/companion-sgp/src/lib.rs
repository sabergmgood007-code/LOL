//! `companion-sgp` —— 跨大区 / 深度战绩查询适配器。
//!
//! LCU 自带的战绩接口只能看当前大区、且条数有限，完整对局详情要走 Riot 的 SGP
//! （Service Gateway Platform）。这条路需要额外取凭据、且有严格的双窗口限流，所以单独成 crate。
//!
//! 当前状态：只有限流器是可用实现。凭据获取与具体接口尚未接入 —— 国服与国际服的
//! 数据源不同，需要分别调研后再定，接入时在 [`SgpClient`] 上补方法即可。

use std::sync::Mutex;
use std::time::Duration;

use tokio::time::Instant;

/// 令牌桶限流器。
///
/// Riot 的限流是双窗口的（例如 20 次/秒 且 100 次/2 分钟），
/// 所以一个客户端通常持两个桶，两个桶都拿到令牌才放行，见 [`SgpClient::acquire`]。
#[derive(Debug)]
pub struct RateLimiter {
    capacity: f64,
    refill_interval: Duration,
    state: Mutex<Bucket>,
}

#[derive(Debug)]
struct Bucket {
    tokens: f64,
    updated_at: Instant,
}

impl RateLimiter {
    /// 每 `per` 时间内最多放行 `capacity` 次。
    pub fn new(capacity: u32, per: Duration) -> Self {
        assert!(capacity > 0, "rate limit capacity must be positive");
        assert!(!per.is_zero(), "rate limit interval must be positive");
        Self {
            capacity: f64::from(capacity),
            refill_interval: per,
            state: Mutex::new(Bucket {
                tokens: f64::from(capacity),
                updated_at: Instant::now(),
            }),
        }
    }

    /// 取一个令牌；桶空时休眠到下一个令牌生成后再试。
    pub async fn acquire(&self) {
        loop {
            let wait = {
                // 限流器的锁只在瞬间持有；即便别的线程在持锁时 panic，桶照样可用
                let mut bucket = self.state.lock().unwrap_or_else(|p| p.into_inner());
                bucket.refill(self.capacity, self.refill_interval);
                if bucket.tokens >= 1.0 {
                    bucket.tokens -= 1.0;
                    return;
                }
                self.refill_interval.mul_f64(1.0 - bucket.tokens)
            };
            tokio::time::sleep(wait).await;
        }
    }
}

impl Bucket {
    fn refill(&mut self, capacity: f64, interval: Duration) {
        let now = Instant::now();
        let elapsed = now.duration_since(self.updated_at).as_secs_f64();
        self.tokens = (self.tokens + elapsed / interval.as_secs_f64()).min(capacity);
        self.updated_at = now;
    }
}

/// 战绩查询客户端的骨架：限流已就绪，接口方法待数据源确定后补充。
pub struct SgpClient {
    burst: RateLimiter,
    sustained: RateLimiter,
}

impl Default for SgpClient {
    fn default() -> Self {
        Self::new()
    }
}

impl SgpClient {
    pub fn new() -> Self {
        Self {
            burst: RateLimiter::new(20, Duration::from_secs(1)),
            sustained: RateLimiter::new(100, Duration::from_secs(120)),
        }
    }

    /// 发请求前调用：短窗口、长窗口各取一个令牌。
    pub async fn acquire(&self) {
        self.burst.acquire().await;
        self.sustained.acquire().await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn requests_within_capacity_go_through_immediately() {
        let limiter = RateLimiter::new(3, Duration::from_secs(1));
        let start = Instant::now();
        for _ in 0..3 {
            limiter.acquire().await;
        }
        assert_eq!(start.elapsed(), Duration::ZERO);
    }

    #[tokio::test(start_paused = true)]
    async fn requests_beyond_capacity_wait_for_refill() {
        let limiter = RateLimiter::new(2, Duration::from_millis(500));
        let start = Instant::now();
        for _ in 0..4 {
            limiter.acquire().await;
        }
        // 前两次立即放行，之后每 500ms 补一个令牌
        assert_eq!(start.elapsed(), Duration::from_secs(1));
    }

    #[tokio::test]
    async fn client_holds_two_windows() {
        let client = SgpClient::new();
        client.acquire().await;
    }
}
