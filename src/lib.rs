use std::path::Path;
use zed::LanguageServerId;
use zed_extension_api::{self as zed, settings::LspSettings, Result};

const INSTALLATION_URL: &str = "https://nagi-sql.dev/docs/latest/installation";

struct NagiExtension;

impl NagiExtension {
    fn make_language_server_command(
        language_server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        let lsp_settings = LspSettings::for_worktree(language_server_id.as_ref(), worktree).ok();
        let binary_settings = lsp_settings
            .as_ref()
            .and_then(|lsp_settings| lsp_settings.binary.as_ref());

        let args = binary_settings
            .and_then(|binary_settings| binary_settings.arguments.as_ref())
            .cloned()
            .unwrap_or_else(|| vec!["lsp".to_string()]);

        let mut env: Vec<(String, String)> = binary_settings
            .and_then(|binary_settings| binary_settings.env.as_ref())
            .map(|env| env.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
            .unwrap_or_default();
        if !env.iter().any(|(key, _)| key == "NO_COLOR") {
            env.push(("NO_COLOR".to_string(), "1".to_string()));
        }

        // The extension does not bundle or download the nagi CLI. The paid Crew
        // plan needs `nagi login` / `nagi logout`, and a Zed extension cannot add
        // commands, so users install the CLI and run those in a terminal. Resolve
        // it in descending priority (same order as the VS Code extension, without
        // the bundled copy):
        // 1. explicit user configuration (`lsp.nagi.binary.path`),
        // 2. `.venv`, 3. `node_modules/.bin`, 4. `nagi` on PATH.
        let command = binary_settings
            .and_then(|binary_settings| binary_settings.path.clone())
            .or_else(|| Self::resolve_installed_binary(worktree))
            .ok_or_else(|| format!("nagi was not found. Install it from {INSTALLATION_URL}"))?;

        Ok(zed::Command { command, args, env })
    }

    fn resolve_installed_binary(worktree: &zed::Worktree) -> Option<String> {
        let binary_name = match zed::current_platform() {
            (zed::Os::Windows, _) => "nagi.exe",
            _ => "nagi",
        };
        let root = worktree.root_path();
        let root = Path::new(&root);

        let venv_script_dir = match zed::current_platform() {
            (zed::Os::Windows, _) => "Scripts",
            _ => "bin",
        };
        let candidates = [
            root.join(".venv").join(venv_script_dir).join(binary_name),
            root.join("node_modules").join(".bin").join(binary_name),
        ];
        candidates
            .into_iter()
            .find(|path| path.is_file())
            .map(|path| path.to_string_lossy().to_string())
            .or_else(|| worktree.which("nagi"))
    }
}

impl zed::Extension for NagiExtension {
    fn new() -> Self {
        Self
    }

    fn language_server_command(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        Self::make_language_server_command(language_server_id, worktree)
    }

    fn language_server_initialization_options(
        &mut self,
        server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<Option<zed::serde_json::Value>> {
        Ok(LspSettings::for_worktree(server_id.as_ref(), worktree)
            .ok()
            .and_then(|settings| settings.initialization_options))
    }

    fn language_server_workspace_configuration(
        &mut self,
        server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<Option<zed::serde_json::Value>> {
        Ok(LspSettings::for_worktree(server_id.as_ref(), worktree)
            .ok()
            .and_then(|settings| settings.settings))
    }
}

zed::register_extension!(NagiExtension);
