use std::fs;
use std::path::Path;
use zed::LanguageServerId;
use zed_extension_api::{self as zed, settings::LspSettings, Result};

const REPOSITORY: &str = "nagi-sql/nagi-sql";
const VERSION_DIR_PREFIX: &str = "nagi-";

struct NagiExtension {
    cached_binary_path: Option<String>,
}

impl NagiExtension {
    fn make_language_server_command(
        &mut self,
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

        // Resolve the binary in descending priority (same order as the VS Code
        // extension, ending with a managed download instead of a bundled copy):
        // 1. explicit user configuration (`lsp.nagi.binary.path`),
        // 2. `.venv`, 3. `node_modules/.bin`, 4. `nagi` on PATH,
        // 5. the path cached by a previous resolution in this Zed process,
        // 6. the latest GitHub release, 7. the newest copy already downloaded.
        if let Some(path) = binary_settings.and_then(|binary_settings| binary_settings.path.clone())
        {
            return Ok(zed::Command {
                command: path,
                args,
                env,
            });
        }

        let binary_name = match zed::current_platform() {
            (zed::Os::Windows, _) => "nagi.exe",
            _ => "nagi",
        };

        if let Some(path) = Self::resolve_project_local_install(worktree, binary_name) {
            return Ok(zed::Command {
                command: path,
                args,
                env,
            });
        }

        let binary_path = if let Some(path) = self.resolve_memory_cached_path() {
            path
        } else {
            match Self::download_fresh_github_release(language_server_id, binary_name) {
                Ok(path) => path,
                Err(err) => Self::resolve_file_cached_path(binary_name).ok_or(err)?,
            }
        };

        self.cached_binary_path = Some(binary_path.clone());

        Ok(zed::Command {
            command: binary_path,
            args,
            env,
        })
    }

    fn resolve_project_local_install(
        worktree: &zed::Worktree,
        binary_name: &str,
    ) -> Option<String> {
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

    fn resolve_memory_cached_path(&self) -> Option<String> {
        self.cached_binary_path
            .as_ref()
            .filter(|path| fs::metadata(path).is_ok_and(|stat| stat.is_file()))
            .cloned()
    }

    fn download_fresh_github_release(
        language_server_id: &LanguageServerId,
        binary_name: &str,
    ) -> Result<String> {
        zed::set_language_server_installation_status(
            language_server_id,
            &zed::LanguageServerInstallationStatus::CheckingForUpdate,
        );
        let release = zed::latest_github_release(
            REPOSITORY,
            zed::GithubReleaseOptions {
                require_assets: true,
                pre_release: false,
            },
        )?;

        let (platform, arch) = zed::current_platform();
        let version = release
            .version
            .strip_prefix('v')
            .unwrap_or(&release.version);

        // Release assets: `nagi-<version>-<arch>-<os>.tar.gz` (a `.zip` on
        // Windows), e.g. `nagi-0.1.0-aarch64-macos.tar.gz`.
        let arch = match arch {
            zed::Architecture::Aarch64 => "aarch64",
            zed::Architecture::X8664 => "x86_64",
            zed::Architecture::X86 => return Err("nagi does not support 32-bit x86".to_string()),
        };
        let os = match platform {
            zed::Os::Mac => "macos",
            zed::Os::Linux => "linux-musl",
            zed::Os::Windows => "windows",
        };
        let asset_stem = format!("nagi-{version}-{arch}-{os}");
        let asset_name = match platform {
            zed::Os::Windows => format!("{asset_stem}.zip"),
            _ => format!("{asset_stem}.tar.gz"),
        };

        let asset = release
            .assets
            .iter()
            .find(|asset| asset.name == asset_name)
            .ok_or_else(|| format!("no asset found matching {asset_name:?}"))?;

        let version_dir = format!("{VERSION_DIR_PREFIX}{version}");
        fs::create_dir_all(&version_dir)
            .map_err(|err| format!("failed to create directory '{version_dir}': {err}"))?;
        let binary_path = format!("{version_dir}/{binary_name}");

        if !fs::metadata(&binary_path).is_ok_and(|stat| stat.is_file()) {
            zed::set_language_server_installation_status(
                language_server_id,
                &zed::LanguageServerInstallationStatus::Downloading,
            );
            match platform {
                // The zip holds `nagi.exe` at its root.
                zed::Os::Windows => {
                    zed::download_file(
                        &asset.download_url,
                        &version_dir,
                        zed::DownloadedFileType::Zip,
                    )
                    .map_err(|err| format!("failed to download file: {err}"))?;
                }
                // The tarball holds `<asset_stem>/nagi`.
                _ => {
                    zed::download_file(
                        &asset.download_url,
                        &version_dir,
                        zed::DownloadedFileType::GzipTar,
                    )
                    .map_err(|err| format!("failed to download file: {err}"))?;
                    fs::rename(
                        format!("{version_dir}/{asset_stem}/{binary_name}"),
                        &binary_path,
                    )
                    .map_err(|err| format!("failed to relocate extracted binary: {err}"))?;
                    zed::make_file_executable(&binary_path)?;
                }
            }

            // Drop older downloads.
            let entries = fs::read_dir(".")
                .map_err(|err| format!("failed to list working directory: {err}"))?;
            for entry in entries {
                let entry =
                    entry.map_err(|err| format!("failed to load directory entry: {err}"))?;
                if entry.file_name().to_str() != Some(&version_dir) {
                    fs::remove_dir_all(entry.path()).ok();
                }
            }
        }

        Ok(binary_path)
    }

    fn parse_release_version(version: &str) -> Option<(u64, u64, u64)> {
        let version = version
            .split_once(['-', '+'])
            .map(|(prefix, _)| prefix)
            .unwrap_or(version);

        let mut parts = version.split('.');
        let (Some(major), Some(minor), Some(patch), None) =
            (parts.next(), parts.next(), parts.next(), parts.next())
        else {
            return None;
        };

        Some((
            major.parse::<u64>().ok()?,
            minor.parse::<u64>().ok()?,
            patch.parse::<u64>().ok()?,
        ))
    }

    fn resolve_file_cached_path(binary_name: &str) -> Option<String> {
        fs::read_dir(".")
            .ok()?
            .filter_map(|entry| {
                let path = entry.ok()?.path();
                let file_name = path.file_name()?.to_str()?;
                let version =
                    Self::parse_release_version(file_name.strip_prefix(VERSION_DIR_PREFIX)?)?;
                let binary_path = path.join(binary_name);
                fs::metadata(&binary_path)
                    .ok()?
                    .is_file()
                    .then_some((version, binary_path))
            })
            .max_by_key(|(version, _)| *version)
            .map(|(_, path)| path.to_string_lossy().to_string())
    }
}

impl zed::Extension for NagiExtension {
    fn new() -> Self {
        Self {
            cached_binary_path: None,
        }
    }

    fn language_server_command(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        self.make_language_server_command(language_server_id, worktree)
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
