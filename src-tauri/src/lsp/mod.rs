//! Language Server Protocol client. Kensa starts a language server that is already on the PATH
//! and asks it for hover text, definitions and references in the files of a request. The server
//! works in the local clone. The files it is asked about are the versions at the request's head.

pub mod frame;
pub mod install;
pub mod manager;
pub mod position;
pub mod registry;
pub mod response;
pub mod rpc;

pub use manager::LspManager;
