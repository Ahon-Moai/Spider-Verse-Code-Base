<?php
/**
 * Admin Store Settings REST Endpoint
 */

require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../db.php';

sendCorsAndHeaders();
header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");
header("Pragma: no-cache");
$admin = requireAdminAuth();

$db = Database::getConnection();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $stmt = $db->query("SELECT setting_key, setting_value FROM store_settings");
    $settings = $stmt->fetchAll(PDO::FETCH_KEY_PAIR) ?: [];
    jsonResponse($settings, 200);

} elseif ($method === 'POST' || $method === 'PUT') {
    verifyCsrfToken();
    $input = getJsonInput();

    if (empty($input) || !is_array($input)) {
        jsonError('Settings payload missing or invalid', 400);
    }

    $config = require __DIR__ . '/../config/config.php';
    $isSqlite = ($config['db']['driver'] === 'sqlite');

    $numericKeys = ['shipping_fee_dhaka', 'shipping_fee_outside_dhaka', 'free_shipping_threshold'];

    try {
        $db->beginTransaction();

        foreach ($input as $key => $val) {
            $key = sanitizeString($key);
            if (!$key) continue;

            if (is_array($val)) {
                $val = json_encode($val);
            } else {
                $val = trim((string)$val);
            }

            if (in_array($key, $numericKeys, true)) {
                if ($val === '') {
                    $val = $key === 'free_shipping_threshold' ? '0' : '0';
                } elseif (!is_numeric($val) || (float)$val < 0) {
                    if ($db->inTransaction()) $db->rollBack();
                    jsonError("Invalid value for {$key}. Please enter a valid non-negative amount.", 400);
                } else {
                    $val = (string)round((float)$val, 2);
                }
            }

            if ($isSqlite) {
                $stmt = $db->prepare("INSERT INTO store_settings (setting_key, setting_value, updated_at) VALUES (:key, :val, CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP");
                $stmt->execute([':key' => $key, ':val' => $val]);
            } else {
                $stmt = $db->prepare("INSERT INTO store_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)");
                $stmt->execute([$key, $val]);
            }
        }

        $logStmt = $db->prepare("INSERT INTO audit_logs (user_id, action, entity, details) VALUES (?, 'update_settings', 'store_settings', 'Updated global store settings')");
        $logStmt->execute([$admin['id']]);

        $db->commit();
        jsonResponse(null, 200, 'Settings saved successfully');

    } catch (\Exception $e) {
        if ($db->inTransaction()) $db->rollBack();
        jsonError('Failed to save settings. Please try again.', 500);
    }

} else {
    jsonError('Method not allowed', 405);
}
