//! 与 LCU 的 WebSocket 连接：握手、订阅、读取事件。
//!
//! 连接断开时发送端被丢弃，接收端读到 `None` —— 由 supervisor 决定何时重连。

use std::sync::Arc;

use companion_model::{ConnParams, Error, Result};
use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::header::AUTHORIZATION;
use tokio_tungstenite::{Connector, connect_async_tls_with_config};

use crate::events::{self, LcuEvent, SUBSCRIBE_MESSAGE};

/// 事件缓冲区大小。LCU 在选人阶段事件很密，缓冲区满了会阻塞读取（背压），不丢事件。
const EVENT_BUFFER: usize = 256;

/// 建立连接并完成订阅，返回事件接收端。
///
/// `auth_header` 是 REST 用的同一个 `Authorization` 值，见 [`crate::LcuClient::auth_header`]。
pub async fn open_event_stream(
    params: &ConnParams,
    tls: Arc<rustls::ClientConfig>,
    auth_header: &str,
) -> Result<mpsc::Receiver<LcuEvent>> {
    let url = format!("wss://127.0.0.1:{}/", params.port);
    let mut request = url
        .into_client_request()
        .map_err(|e| Error::Internal(format!("构造 WebSocket 请求失败：{e}")))?;
    let header_value = auth_header
        .parse()
        .map_err(|_| Error::Internal("鉴权头格式非法".into()))?;
    request.headers_mut().insert(AUTHORIZATION, header_value);

    let (mut stream, _response) =
        connect_async_tls_with_config(request, None, false, Some(Connector::Rustls(tls)))
            .await
            .map_err(|e| Error::ConnectionLost(format!("WebSocket 握手失败：{e}")))?;

    stream
        .send(Message::text(SUBSCRIBE_MESSAGE))
        .await
        .map_err(|e| Error::ConnectionLost(format!("WebSocket 订阅失败：{e}")))?;

    let (tx, rx) = mpsc::channel(EVENT_BUFFER);
    tokio::spawn(async move {
        loop {
            let message = match stream.next().await {
                Some(message) => message,
                None => break,
            };
            match message {
                Ok(Message::Text(text)) => {
                    // 没有订阅者了就不再读
                    if let Some(event) = events::parse(&text)
                        && tx.send(event).await.is_err()
                    {
                        break;
                    }
                }
                Ok(Message::Ping(payload)) => {
                    // 对端探活，原样回应
                    if stream.send(Message::Pong(payload)).await.is_err() {
                        break;
                    }
                }
                Ok(Message::Pong(_)) => {}
                Ok(Message::Close(reason)) => {
                    tracing::debug!(?reason, "lcu websocket closed by peer");
                    break;
                }
                Ok(Message::Binary(_) | Message::Frame(_)) => {}
                Err(e) => {
                    tracing::debug!(error = %e, "lcu websocket stream ended");
                    break;
                }
            }
        }
    });

    Ok(rx)
}
