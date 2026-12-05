fn main() {
    // Seules ces quatre commandes existent côté Windows ; chacune doit être autorisée
    // explicitement dans capabilities/main.json (rien d'autre n'est exposé à l'interface).
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&["secure_get", "secure_set", "secure_remove", "device_name"]),
        ),
    )
    .expect("échec du script de construction Tauri");
}
