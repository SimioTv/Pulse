// Pas de console noire derrière la fenêtre en version finale.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Pulse pour Windows.
//!
//! La coquille ne fait que trois choses : ouvrir la fenêtre, servir l'interface (copie locale de
//! ../dist, aucun contenu distant) et offrir un petit coffre pour les secrets (clé du coffre chiffré,
//! session, identifiant de l'appareil). Le coffre utilise le Gestionnaire d'identification de
//! Windows : les valeurs y sont chiffrées par DPAPI et lisibles seulement par ton compte Windows.

const SERVICE: &str = "app.pulse.desktop";
/// Le Gestionnaire d'identification limite une valeur à 2 560 octets (1 280 caractères en UTF-16).
const MAX_VALUE_CHARS: usize = 1200;

/// Noms acceptés : courts, lettres, chiffres et . _ - uniquement.
fn valid_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 64
        && key.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

fn entry(key: &str) -> Result<keyring::Entry, String> {
    if !valid_key(key) {
        return Err("nom de clé refusé".into());
    }
    keyring::Entry::new(SERVICE, key).map_err(|e| e.to_string())
}

#[tauri::command]
fn secure_get(key: String) -> Result<Option<String>, String> {
    match entry(&key)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn secure_set(key: String, value: String) -> Result<(), String> {
    if value.chars().count() > MAX_VALUE_CHARS {
        return Err("valeur trop longue".into());
    }
    entry(&key)?.set_password(&value).map_err(|e| e.to_string())
}

#[tauri::command]
fn secure_remove(key: String) -> Result<(), String> {
    match entry(&key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Nom de l'ordinateur (« PC-ARTHUR »), montré aux autres appareils lors d'une demande de synchronisation.
#[tauri::command]
fn device_name() -> String {
    std::env::var("COMPUTERNAME")
        .unwrap_or_default()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ' '))
        .take(64)
        .collect()
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![secure_get, secure_set, secure_remove, device_name])
        .run(tauri::generate_context!())
        .expect("Pulse n'a pas pu démarrer");
}

#[cfg(test)]
mod tests {
    use super::valid_key;

    #[test]
    fn key_names() {
        assert!(valid_key("vault.key.v1"));
        assert!(valid_key("session"));
        assert!(!valid_key(""));
        assert!(!valid_key("../x"));
        assert!(!valid_key("a b"));
        assert!(!valid_key(&"a".repeat(65)));
    }
}
