//! `companion-http` —— HTTP 客户端工厂。
//!
//! 项目里有两类 HTTPS 目标，信任策略完全不同：
//!
//! * **本机自签名服务**（LCU、Live Client）：证书是客户端每次启动随机生成的自签名证书，
//!   没有证书链可校验，只能"信任回环地址上的任意证书"。见 [`loopback_client`]。
//! * **公网数据源**（Data Dragon 等）：走标准的 WebPKI 根证书校验。见 [`public_client`]。
//!
//! 统一使用 rustls + ring：ring 能在 windows-gnu 工具链上编译，而 rustls 默认的 aws-lc-rs 不能。
//! TLS 配置在这里构建好后显式传给 reqwest / tokio-tungstenite，所以依赖里不需要任何内置加密提供者。

use std::sync::Arc;
use std::time::Duration;

use companion_model::{Error, Result};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::{CryptoProvider, WebPkiSupportedAlgorithms};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{DigitallySignedStruct, RootCertStore, SignatureScheme};

const LOOPBACK_TIMEOUT: Duration = Duration::from_secs(10);
const PUBLIC_TIMEOUT: Duration = Duration::from_secs(30);

fn ring_provider() -> Arc<CryptoProvider> {
    // rustls 0.23.48 起把它标为弃用（理由是不支持后量子算法），
    // 但 windows-gnu 上只有它能编译，所以这里显式选用并压掉弃用告警。
    #[allow(deprecated)]
    let provider = rustls::crypto::ring::default_provider();
    Arc::new(provider)
}

/// 信任回环地址上任意证书的校验器。
///
/// 这是刻意的"不安全"：LCU 与 Live Client 的证书无法校验。作为边界，它只放行
/// `127.0.0.1` / `::1` / `localhost` —— 这份配置即使被误用到公网目标上也会握手失败。
#[derive(Debug)]
struct LoopbackVerifier {
    algorithms: WebPkiSupportedAlgorithms,
}

impl ServerCertVerifier for LoopbackVerifier {
    fn verify_server_cert(
        &self,
        _end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        let host = server_name.to_str();
        if host != "127.0.0.1" && host != "::1" && host != "localhost" {
            return Err(rustls::Error::General(format!(
                "本机专用的 TLS 配置不能用于 `{host}`"
            )));
        }
        Ok(ServerCertVerified::assertion())
    }

    // 不校验证书链，但握手签名照常校验：保证对端确实持有证书对应的私钥
    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(message, cert, dss, &self.algorithms)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(message, cert, dss, &self.algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.algorithms.supported_schemes()
    }
}

/// 访问本机自签名服务的 TLS 配置。REST（reqwest）与 WebSocket（tokio-tungstenite）共用同一份。
pub fn loopback_tls_config() -> Arc<rustls::ClientConfig> {
    let provider = ring_provider();
    rustls::ClientConfig::builder_with_provider(provider.clone())
        .with_safe_default_protocol_versions()
        .expect("ring supports the default TLS protocol versions")
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(LoopbackVerifier {
            algorithms: provider.signature_verification_algorithms,
        }))
        .with_no_client_auth()
        .into()
}

/// 访问公网数据源的 TLS 配置（Mozilla 的 WebPKI 根证书）。
pub fn public_tls_config() -> Result<Arc<rustls::ClientConfig>> {
    let mut roots = RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let config = rustls::ClientConfig::builder_with_provider(ring_provider())
        .with_safe_default_protocol_versions()
        .map_err(|e| Error::Internal(format!("初始化 TLS 失败：{e}")))?
        .with_root_certificates(roots)
        .with_no_client_auth();
    Ok(Arc::new(config))
}

/// 访问 LCU / Live Client 的客户端。
///
/// 显式禁用代理：用户开着系统代理（Clash 等）时，发往 127.0.0.1 的请求不该被代理接管。
pub fn loopback_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        // 注意参数不能再包一层 Option：reqwest 内部会自己包，包两层会导致类型识别失败
        .tls_backend_preconfigured(loopback_tls_config().as_ref().clone())
        .no_proxy()
        .http1_only()
        .timeout(LOOPBACK_TIMEOUT)
        .build()
        .map_err(|e| Error::internal("构建本机 HTTP 客户端失败", e))
}

/// 访问公网数据源的客户端。遵循系统代理设置。
pub fn public_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .tls_backend_preconfigured(public_tls_config()?.as_ref().clone())
        .timeout(PUBLIC_TIMEOUT)
        .build()
        .map_err(|e| Error::internal("构建公网 HTTP 客户端失败", e))
}

/// 访问公网数据源、但不经过任何代理的客户端。
/// 用户开着系统代理但代理线路抖动时，用它作为兜底线路。
pub fn public_direct_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .tls_backend_preconfigured(public_tls_config()?.as_ref().clone())
        .no_proxy()
        .timeout(PUBLIC_TIMEOUT)
        .build()
        .map_err(|e| Error::internal("构建公网直连 HTTP 客户端失败", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn verifier() -> LoopbackVerifier {
        LoopbackVerifier {
            algorithms: ring_provider().signature_verification_algorithms,
        }
    }

    #[test]
    fn both_tls_configs_build() {
        // 两份配置必须来自不同的提供者实例，但都基于同一个 ring 提供者
        let loopback = loopback_tls_config();
        let public = public_tls_config().unwrap();
        assert!(!Arc::ptr_eq(&loopback, &public));
        assert!(loopback.max_fragment_size.is_none());
    }

    #[test]
    fn clients_build() {
        loopback_client().unwrap();
        public_client().unwrap();
        public_direct_client().unwrap();
    }

    #[test]
    fn verifier_rejects_everything_except_loopback() {
        let verifier = verifier();
        let cert = CertificateDer::from(Vec::new());
        let now = UnixTime::now();
        for allowed in ["127.0.0.1", "::1", "localhost"] {
            let name = ServerName::try_from(allowed).unwrap();
            assert!(
                verifier
                    .verify_server_cert(&cert, &[], &name, &[], now)
                    .is_ok(),
                "{allowed}"
            );
        }
        for rejected in ["example.com", "192.168.1.10", "lcu.riotgames.com"] {
            let name = ServerName::try_from(rejected).unwrap();
            assert!(
                verifier
                    .verify_server_cert(&cert, &[], &name, &[], now)
                    .is_err(),
                "{rejected}"
            );
        }
    }
}
