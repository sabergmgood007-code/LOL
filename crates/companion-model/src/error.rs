//! 统一错误类型。
//!
//! 前端拿到的永远是 `{ code, message }`：分支判断用稳定的 `code`，`message` 只用于展示。
//! 新增错误时同时补一个 code，并在前端 `src/types/ipc.ts` 的 `ErrorCode` 里登记。

use serde::{Serialize, Serializer};
use std::time::SystemTimeError;

pub type Result<T, E = Error> = std::result::Result<T, E>;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("英雄联盟客户端未运行")]
    ClientNotRunning,

    #[error("尚未连接到客户端，请稍候")]
    ClientNotConnected,

    #[error("客户端连接已断开：{0}")]
    ConnectionLost(String),

    #[error("客户端接口请求失败：{0}")]
    LcuRequest(String),

    #[error("客户端接口返回 HTTP {status}：{body}")]
    LcuStatus { status: u16, body: String },

    #[error("局内实时数据请求失败：{0}")]
    LiveRequest(String),

    #[error("数据解析失败：{0}")]
    Parse(String),

    #[error("本地存储错误：{0}")]
    Storage(String),

    #[error("静态资源同步失败：{0}")]
    Asset(String),

    #[error("功能尚未实现：{0}")]
    NotImplemented(&'static str),

    #[error("内部错误：{0}")]
    Internal(String),
}

impl Error {
    pub fn code(&self) -> &'static str {
        match self {
            Self::ClientNotRunning => "CLIENT_NOT_RUNNING",
            Self::ClientNotConnected => "CLIENT_NOT_CONNECTED",
            Self::ConnectionLost(_) => "CONNECTION_LOST",
            Self::LcuRequest(_) => "LCU_REQUEST_FAILED",
            Self::LcuStatus { .. } => "LCU_HTTP_ERROR",
            Self::LiveRequest(_) => "LIVE_REQUEST_FAILED",
            Self::Parse(_) => "PARSE_ERROR",
            Self::Storage(_) => "STORAGE_ERROR",
            Self::Asset(_) => "ASSET_ERROR",
            Self::NotImplemented(_) => "NOT_IMPLEMENTED",
            Self::Internal(_) => "INTERNAL_ERROR",
        }
    }

    pub fn internal(context: &str, source: impl std::fmt::Display) -> Self {
        Self::Internal(format!("{context}: {source}"))
    }
}

impl From<serde_json::Error> for Error {
    fn from(e: serde_json::Error) -> Self {
        Self::Parse(e.to_string())
    }
}

impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Self::Storage(e.to_string())
    }
}

impl From<SystemTimeError> for Error {
    fn from(e: SystemTimeError) -> Self {
        Self::Internal(e.to_string())
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("Error", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_to_code_and_message() {
        let err = Error::LcuStatus {
            status: 404,
            body: "not found".into(),
        };
        let json = serde_json::to_value(&err).unwrap();
        assert_eq!(json["code"], "LCU_HTTP_ERROR");
        assert_eq!(json["message"], "客户端接口返回 HTTP 404：not found");
    }

    #[test]
    fn every_code_is_unique() {
        let errors = [
            Error::ClientNotRunning,
            Error::ClientNotConnected,
            Error::ConnectionLost(String::new()),
            Error::LcuRequest(String::new()),
            Error::LcuStatus {
                status: 500,
                body: String::new(),
            },
            Error::LiveRequest(String::new()),
            Error::Parse(String::new()),
            Error::Storage(String::new()),
            Error::Asset(String::new()),
            Error::NotImplemented("x"),
            Error::Internal(String::new()),
        ];
        let codes: Vec<&str> = errors.iter().map(Error::code).collect();
        for (i, code) in codes.iter().enumerate() {
            assert!(!codes[..i].contains(code), "duplicate code {code}");
        }
    }
}
