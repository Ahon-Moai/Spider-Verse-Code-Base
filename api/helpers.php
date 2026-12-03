<?php
/**
 * API Helpers & Security Utilities
 */

// Set secure CORS and JSON Headers
function sendCorsAndHeaders() {
    $config = require __DIR__ . '/config/config.php';
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '*';
    $allowed = $config['allowed_origin'];

    if ($allowed === '*' || $allowed === $origin) {
        header("Access-Control-Allow-Origin: " . ($allowed === '*' ? '*' : $origin));
    } else {
        header("Access-Control-Allow-Origin: $allowed");
    }

    header("Access-Control-Allow-Credentials: true");
    header("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS");
    header("Access-Control-Allow-Headers: Content-Type, Authorization, X-CSRF-Token, X-Requested-With");
    header("Content-Type: application/json; charset=UTF-8");
    header("X-Content-Type-Options: nosniff");
    header("X-Frame-Options: SAMEORIGIN");
    header("X-XSS-Protection: 1; mode=block");

    $requestMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($requestMethod === 'OPTIONS') {
        http_response_code(200);
        exit;
    }
}

// Decode HTML entities iteratively without double-encoding
function decodeHtmlString($val, bool $shouldTrim = false) {
    if ($val === null) return null;
    $text = str_replace("\0", '', (string)$val);
    if (strpos($text, 'data:') === 0) {
        return $shouldTrim ? trim($text) : $text;
    }

    for ($i = 0; $i < 4; $i++) {
        $next = str_ireplace('%26amp;', '&', $text);
        $next = html_entity_decode($next, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        if ($next === $text) break;
        $text = $next;
    }

    $text = str_replace("\xC2\xA0", ' ', $text);
    return $shouldTrim ? trim($text) : $text;
}

// Recursively decode HTML entities inside API payloads (skips raw *_json blobs and binary tokens)
function decodeRecursive($data, ?string $keyName = null) {
    if (is_string($data)) {
        if ($keyName !== null && (
            substr($keyName, -5) === '_json' ||
            $keyName === 'raw_response' ||
            $keyName === 'csrf_token'
        )) {
            return $data;
        }
        return decodeHtmlString($data, false);
    }
    if (is_array($data)) {
        $out = [];
        foreach ($data as $k => $v) {
            $out[$k] = decodeRecursive($v, is_string($k) ? $k : null);
        }
        return $out;
    }
    return $data;
}

// Send structured JSON response
function jsonResponse($data = null, int $statusCode = 200, string $message = '') {
    http_response_code($statusCode);
    $response = [
        'success' => $statusCode >= 200 && $statusCode < 300,
        'status' => $statusCode,
    ];

    if ($message !== '') {
        $response['message'] = decodeHtmlString($message, false);
    }

    if ($data !== null) {
        $response['data'] = decodeRecursive($data);
    }

    echo json_encode($response, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

// Send structured error response
function jsonError(string $message, int $statusCode = 400, $errors = null) {
    http_response_code($statusCode);
    $response = [
        'success' => false,
        'status' => $statusCode,
        'error' => decodeHtmlString($message, false)
    ];
    if ($errors !== null) {
        $response['errors'] = decodeRecursive($errors);
    }
    echo json_encode($response, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

// Read JSON input body
function getJsonInput() {
    $input = file_get_contents('php://input');
    if (empty($input)) {
        return $_POST;
    }
    $decoded = json_decode($input, true);
    return is_array($decoded) ? $decoded : [];
}

// Start PHP session safely
function initSession() {
    if (session_status() === PHP_SESSION_NONE) {
        ini_set('session.cookie_httponly', 1);
        ini_set('session.use_only_cookies', 1);
        ini_set('session.cookie_samesite', 'Lax');
        session_start();
    }
}

// Generate CSRF token
function getCsrfToken() {
    initSession();
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

// Verify CSRF token
function verifyCsrfToken() {
    initSession();
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_POST['csrf_token'] ?? null;
    if (!$token || !hash_equals($_SESSION['csrf_token'] ?? '', $token)) {
        jsonError('Invalid or missing CSRF token', 403);
    }
}

// Verify Admin Session
function requireAdminAuth() {
    initSession();
    if (empty($_SESSION['admin_user_id'])) {
        jsonError('Unauthorized admin access required', 401);
    }
    return $_SESSION['admin_user'];
}

// Sanitize string (strip null bytes, decode accidental HTML entities, trim — SQL is parameterized)
function sanitizeString($val) {
    if (is_null($val)) return null;
    return decodeHtmlString($val, true);
}

// Slugify string
function slugify($text) {
    $text = preg_replace('~[^\pL\d]+~u', '-', $text);
    $text = iconv('utf-8', 'us-ascii//TRANSLIT', $text);
    $text = preg_replace('~[^-\w]+~', '', $text);
    $text = trim($text, '-');
    $text = preg_replace('~-+~', '-', $text);
    $text = strtolower($text);
    return empty($text) ? 'n-a' : $text;
}
