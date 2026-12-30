//! StoryStage 2 native shell.
//!
//! Opens the studio in a window, reads the school lock (WP15.3, spec 05 section 3), carries the
//! Prompter's requests (WP15.2, section 2), keeps a desktop install up to date (WP15.7,
//! section 4), hands speech input its checked model (section 5) and keeps pupils' folders
//! (section 6). No API key ever crosses into the webview.

#[cfg(target_os = "android")]
mod android_assets;
mod backstage;
mod bodies;
mod classes;
mod closing;
mod films;
mod key_dialog;
mod links;
#[cfg(target_os = "macos")]
mod mac_menu;
#[cfg(target_os = "macos")]
mod mac_quit;
mod picker;
mod prompter;
#[cfg(windows)]
mod session_end;
mod speech;
mod speech_files;
mod updates;
mod writing;

use storystage_policy::PolicyInForce;
use tauri::{AppHandle, Manager, State};

/// The policy in force, as read at start-up. Nothing writes the policy from here.
#[tauri::command]
fn policy_in_force(policy: State<'_, PolicyInForce>) -> PolicyInForce {
    policy.inner().clone()
}

/// The installed version, for About (spec 05 section 4.6).
#[tauri::command]
fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[cfg(target_os = "android")]
fn read_policy(app: &AppHandle) -> PolicyInForce {
    use tauri_plugin_managed_config::ManagedConfig;

    match app.state::<ManagedConfig<tauri::Wry>>().read() {
        Ok(pairs) => PolicyInForce::from_managed(pairs),
        Err(_) => PolicyInForce::unreadable("The school's settings can't be read."),
    }
}

#[cfg(not(target_os = "android"))]
fn read_policy(_app: &AppHandle) -> PolicyInForce {
    storystage_policy::read_installed()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Speak line's engine and whisper.js, from the app itself (spec 06, 1.11 and 4.6).
    let mut context = tauri::generate_context!();
    speech_files::SpeechAssets::wrap(&mut context);
    // Opens About's credit links in the system's browser, from Rust only (links.rs).
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(target_os = "android")]
    let builder = builder
        .plugin(tauri_plugin_managed_config::init())
        .plugin(tauri_plugin_secure_key::init())
        // For the files the system's dialog picks (picker.rs), from Rust only. Bundled files are
        // read through android_assets, never this plugin, which would copy them to the cache.
        .plugin(tauri_plugin_fs::init())
        // The file dialog, from Rust only (spec 05 section 6.5, decision 0070).
        .plugin(tauri_plugin_dialog::init());
    // iPad's own Files dialogs, from Rust only (spec 05 section 6.5).
    // The key's system dialog (spec 05 section 1.2); the key itself goes to the Keychain.
    #[cfg(target_os = "ios")]
    let builder = builder.plugin(tauri_plugin_files_export::init()).plugin(tauri_plugin_secure_key::init());
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        // The file dialog, from Rust only: no window is given its permissions (spec 05 section 6.5).
        .plugin(tauri_plugin_dialog::init());
    #[cfg(target_os = "macos")]
    let builder = builder.menu(mac_menu::menu).on_menu_event(mac_menu::chosen);
    builder
        // The shipped Backstage, read-only, at backstage://localhost/ (decision 0062).
        .register_asynchronous_uri_scheme_protocol(backstage::SCHEME, |context, request, responder| {
            let app = context.app_handle().clone();
            std::thread::spawn(move || responder.respond(backstage::handle(&app, &request)));
        })
        .setup(|app| {
            let policy = read_policy(app.handle());
            app.manage(policy);
            app.manage(prompter::Prompter::default());
            app.manage(speech::Speech::default());
            app.manage(classes::Classes::new(app.handle()));
            app.manage(storystage_classes::bodies::Parts::default());
            app.manage(picker::Picker::default());
            app.manage(films::Films::default());
            app.manage(writing::Writing::default());
            // The cache copies of bundled files that builds before WP15c's reader left behind.
            #[cfg(target_os = "android")]
            android_assets::remove_old_copies(app.handle());
            #[cfg(desktop)]
            {
                app.manage(closing::Closing::default());
                updates::start(app.handle());
                films::clear_left_behind(app.handle());
            }
            // Last, once every command's state is managed (links.rs).
            links::main_window(app)?;
            #[cfg(windows)]
            session_end::watch(app.handle());
            #[cfg(target_os = "macos")]
            mac_quit::watch(app.handle());
            Ok(())
        })
        .on_window_event(|_window, _event| {
            #[cfg(desktop)]
            match _event {
                // A close waits for the film to be saved (closing.rs).
                tauri::WindowEvent::CloseRequested { api, .. } => closing::requested(_window, api),
                tauri::WindowEvent::Destroyed if _window.label() == "main" => {
                    updates::window_closed(_window.app_handle());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            policy_in_force,
            app_version,
            backstage::backstage_folder,
            links::open_link,
            links::open_report_email,
            prompter::prompter_send,
            prompter::prompter_cancel,
            prompter::prompter_status,
            prompter::prompter_pupil,
            prompter::prompter_usage,
            prompter::key_add,
            prompter::key_status,
            prompter::key_remove,
            speech::speech_models,
            speech::speech_model_load,
            speech::speech_model_download,
            speech::speech_model_cancel,
            speech::speech_model_remove,
            bodies::body_kind,
            bodies::body_part,
            bodies::body_drop,
            classes::classes_read,
            classes::classes_write,
            classes::classes_remove,
            classes::classes_list,
            classes::classes_move,
            picker::picker_kind,
            picker::picker_save,
            picker::picker_save_film,
            picker::picker_open,
            picker::picker_collect_start,
            picker::picker_collect_write,
            picker::picker_collect_finish,
            picker::picker_hand_back_start,
            picker::picker_hand_back_read,
            picker::picker_end,
            films::picker_film_start,
            films::picker_film_write,
            films::picker_film_finish,
            films::picker_film_discard,
            updates::update_watch,
            updates::update_check,
            updates::update_download,
            updates::update_cancel,
            updates::update_not_now,
            updates::update_install_now,
            updates::update_install_on_close,
            updates::update_automatic,
            closing::close_watch,
            closing::close_answer,
            closing::close_now,
        ])
        .build(context)
        .expect("error while running StoryStage 2")
        .run(|_app, _event| {
            #[cfg(desktop)]
            if let tauri::RunEvent::Exit = _event {
                updates::install_on_exit(_app);
            }
        });
}
