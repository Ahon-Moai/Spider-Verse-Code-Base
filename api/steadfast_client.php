<?php
/**
 * Steadfast Courier API v1 Client & Helpers
 *
 * Official Packzy/Steadfast API v1 integration.
 * All requests run strictly server-side using credentials from config.php / .env.
 */

require_once __DIR__ . '/helpers.php';

function getSteadfastConfig(): array {
    $config = require __DIR__ . '/config/config.php';
    $sf = $config['steadfast'] ?? [];

    $apiKey = trim((string)($sf['api_key'] ?? ''));
    $secretKey = trim((string)($sf['secret_key'] ?? ''));
    $rawBaseUrl = rtrim(trim((string)($sf['base_url'] ?? 'https://portal.packzy.com/api/v1')), '/');
    if ($rawBaseUrl === '') {
        $rawBaseUrl = 'https://portal.packzy.com/api/v1';
    }

    // Strict URL validation to ensure HTTPS outbound calls only
    $parsed = parse_url($rawBaseUrl);
    $scheme = strtolower($parsed['scheme'] ?? '');
    $host = strtolower($parsed['host'] ?? '');
    if ($scheme !== 'https' || $host === '' || isset($parsed['user']) || isset($parsed['pass'])) {
        $rawBaseUrl = 'https://portal.packzy.com/api/v1';
    }

    return [
        'api_key' => $apiKey,
        'secret_key' => $secretKey,
        'base_url' => $rawBaseUrl,
        'configured' => ($apiKey !== '' && $secretKey !== ''),
    ];
}

function steadfastDecodeText(?string $value): string {
    if ($value === null) return '';
    $decoded = $value;
    // Decode up to 2 passes for double-encoded legacy strings
    for ($i = 0; $i < 2; $i++) {
        $next = html_entity_decode($decoded, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        if ($next === $decoded) break;
        $decoded = $next;
    }
    return trim(preg_replace('/\s+/u', ' ', $decoded));
}

function normalizeSteadfastPhone(?string $rawPhone): array {
    $cleaned = steadfastDecodeText($rawPhone);
    // Remove spaces, dashes, parentheses, dots
    $digitsOnly = preg_replace('/[^\d+]/', '', $cleaned);
    if ($digitsOnly === null) $digitsOnly = '';

    if (str_starts_with($digitsOnly, '+880')) {
        $digitsOnly = '0' . substr($digitsOnly, 4);
    } elseif (str_starts_with($digitsOnly, '880') && strlen($digitsOnly) === 13) {
        $digitsOnly = '0' . substr($digitsOnly, 3);
    } elseif (preg_match('/^1[3-9][0-9]{8}$/', $digitsOnly)) {
        $digitsOnly = '0' . $digitsOnly;
    }

    // Remove any remaining '+'
    $digitsOnly = ltrim($digitsOnly, '+');

    if (!preg_match('/^01[3-9][0-9]{8}$/', $digitsOnly)) {
        return [
            'valid' => false,
            'phone' => $digitsOnly,
            'error' => 'Invalid Bangladesh mobile number for Steadfast (must be 11 digits starting with 013-019).',
        ];
    }

    return [
        'valid' => true,
        'phone' => $digitsOnly,
        'error' => null,
    ];
}

function calculateOrderCodAmount(array $order): float {
    if (isset($order['remaining_cod_amount']) && $order['remaining_cod_amount'] !== null && $order['remaining_cod_amount'] !== '') {
        return max(0.0, round((float)$order['remaining_cod_amount'], 2));
    }

    $orderType = $order['order_type'] ?? 'standard';
    $total = max(0.0, (float)($order['total_amount'] ?? 0));

    if ($orderType === 'full_payment') {
        return 0.0;
    }

    if ($orderType === 'booking') {
        $advance = isset($order['advance_amount']) && $order['advance_amount'] !== null
            ? (float)$order['advance_amount']
            : round($total * 0.30, 2);
        return max(0.0, round($total - $advance, 2));
    }

    $deliveryFee = max(0.0, (float)($order['delivery_fee'] ?? 0));
    $advance = isset($order['advance_amount']) && $order['advance_amount'] !== null
        ? (float)$order['advance_amount']
        : $deliveryFee;
    return max(0.0, round($total - $advance, 2));
}

function buildSteadfastOrderPayload(array $order, array $items = []): array {
    $invoice = substr(preg_replace('/[^A-Za-z0-9_-]/', '', (string)($order['order_number'] ?? '')), 0, 100);
    $recipientName = substr(steadfastDecodeText($order['customer_name'] ?? ''), 0, 100);
    $recipientAddress = substr(steadfastDecodeText($order['shipping_address'] ?? ''), 0, 250);
    $phoneCheck = normalizeSteadfastPhone($order['customer_phone'] ?? '');
    $codAmount = calculateOrderCodAmount($order);

    $errors = [];
    if ($invoice === '') {
        $errors[] = 'Missing valid order number/invoice.';
    }
    if ($recipientName === '') {
        $errors[] = 'Customer name is required.';
    }
    if ($recipientAddress === '') {
        $errors[] = 'Shipping address is required.';
    }
    if (!$phoneCheck['valid']) {
        $errors[] = $phoneCheck['error'];
    }

    // Build concise courier note
    $itemParts = [];
    foreach ($items as $it) {
        $name = steadfastDecodeText($it['product_name'] ?? '');
        $size = steadfastDecodeText($it['selected_size'] ?? '');
        $color = steadfastDecodeText($it['selected_color'] ?? '');
        $chosenSize = steadfastDecodeText($it['chosen_size'] ?? '');
        $qty = (int)($it['quantity'] ?? 1);
        if ($name !== '') {
            $meta = [];
            if ($size !== '' && (strcasecmp($size, 'Standard') !== 0 || ($color === '' && $chosenSize === ''))) {
                $meta[] = $size;
            }
            if ($color !== '') $meta[] = "Color: {$color}";
            if ($chosenSize !== '') $meta[] = "Size: {$chosenSize}";
            $itemParts[] = (!empty($meta) ? "{$name} (" . implode(' · ', $meta) . ")" : $name) . " x{$qty}";
        }
    }
    $noteSegments = [];
    $orderType = $order['order_type'] ?? 'standard';
    if ($orderType === 'booking') {
        $noteSegments[] = '[PRE-ORDER 30% PAID]';
    } elseif ($orderType === 'full_payment') {
        $noteSegments[] = '[100% PAID - NO COD]';
    }
    if (!empty($itemParts)) {
        $noteSegments[] = implode(', ', $itemParts);
    }
    $custNote = steadfastDecodeText($order['payment_note'] ?? '');
    if ($custNote !== '') {
        $noteSegments[] = $custNote;
    }
    $note = substr(implode(' | ', $noteSegments), 0, 250);

    return [
        'valid' => empty($errors),
        'errors' => $errors,
        'payload' => [
            'invoice' => $invoice,
            'recipient_name' => $recipientName,
            'recipient_phone' => $phoneCheck['phone'],
            'recipient_address' => $recipientAddress,
            'cod_amount' => $codAmount,
            'note' => $note,
        ],
    ];
}

function steadfastRequest(string $method, string $path, ?array $body = null): array {
    $cfg = getSteadfastConfig();
    if (!$cfg['configured']) {
        return [
            'ok' => false,
            'http_code' => 503,
            'error' => 'Steadfast API credentials are not configured on the server (.env or config.local.php).',
            'data' => null,
            'raw' => null,
        ];
    }

    $cleanPath = '/' . ltrim($path, '/');
    $url = $cfg['base_url'] . $cleanPath;

    $headers = [
        'Api-Key: ' . $cfg['api_key'],
        'Secret-Key: ' . $cfg['secret_key'],
        'Content-Type: application/json',
        'Accept: application/json',
    ];

    $jsonBody = $body !== null ? json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;
    $httpCode = 0;
    $responseBody = false;
    $transportError = null;

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => strtoupper($method),
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => 20,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        ]);
        if ($jsonBody !== null && strtoupper($method) !== 'GET') {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $jsonBody);
        }
        $responseBody = curl_exec($ch);
        if ($responseBody === false) {
            $transportError = 'Steadfast network error: ' . curl_error($ch);
        }
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
    } else {
        $opts = [
            'http' => [
                'method' => strtoupper($method),
                'header' => implode("\r\n", $headers) . "\r\n",
                'timeout' => 20,
                'ignore_errors' => true,
            ],
            'ssl' => [
                'verify_peer' => true,
                'verify_peer_name' => true,
            ],
        ];
        if ($jsonBody !== null && strtoupper($method) !== 'GET') {
            $opts['http']['content'] = $jsonBody;
        }
        $ctx = stream_context_create($opts);
        $responseBody = @file_get_contents($url, false, $ctx);
        if ($responseBody === false) {
            $transportError = 'Steadfast network request failed.';
        }
        if (isset($http_response_header) && is_array($http_response_header)) {
            foreach ($http_response_header as $hdr) {
                if (preg_match('/^HTTP\/\S+\s+(\d{3})/i', $hdr, $m)) {
                    $httpCode = (int)$m[1];
                }
            }
        }
    }

    if ($transportError !== null) {
        return [
            'ok' => false,
            'http_code' => $httpCode ?: 502,
            'error' => $transportError,
            'data' => null,
            'raw' => null,
        ];
    }

    $decoded = is_string($responseBody) ? json_decode($responseBody, true) : null;
    if (!is_array($decoded)) {
        return [
            'ok' => false,
            'http_code' => $httpCode ?: 502,
            'error' => 'Invalid response received from Steadfast API (HTTP ' . ($httpCode ?: 'unknown') . ').',
            'data' => null,
            'raw' => is_string($responseBody) ? substr($responseBody, 0, 2000) : null,
        ];
    }

    $apiStatus = isset($decoded['status']) ? (int)$decoded['status'] : $httpCode;
    $isSuccess = ($httpCode >= 200 && $httpCode < 300) && ($apiStatus === 200 || $apiStatus === 201);

    $errorMessage = null;
    if (!$isSuccess) {
        if (!empty($decoded['errors']) && is_array($decoded['errors'])) {
            $flatErrors = [];
            foreach ($decoded['errors'] as $field => $msgs) {
                if (is_array($msgs)) {
                    $flatErrors[] = $field . ': ' . implode(', ', array_map('strval', $msgs));
                } else {
                    $flatErrors[] = (string)$msgs;
                }
            }
            $errorMessage = implode(' | ', $flatErrors);
        } elseif (!empty($decoded['message']) && is_string($decoded['message'])) {
            $errorMessage = $decoded['message'];
        } else {
            $errorMessage = 'Steadfast API rejected the request (status ' . $apiStatus . ').';
        }
    }

    return [
        'ok' => $isSuccess,
        'http_code' => $httpCode,
        'error' => $errorMessage,
        'data' => $decoded,
        'raw' => json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    ];
}

function steadfastCreateOrder(array $payload): array {
    return steadfastRequest('POST', '/create_order', $payload);
}

function steadfastCreateBulkOrders(array $items): array {
    return steadfastRequest('POST', '/create_order/bulk-order', [
        'data' => array_values($items),
    ]);
}

function steadfastGetStatusByCid(string $consignmentId): array {
    return steadfastRequest('GET', '/status_by_cid/' . rawurlencode($consignmentId));
}

function steadfastGetStatusByInvoice(string $invoice): array {
    return steadfastRequest('GET', '/status_by_invoice/' . rawurlencode($invoice));
}

function steadfastGetStatusByTrackingCode(string $trackingCode): array {
    return steadfastRequest('GET', '/status_by_trackingcode/' . rawurlencode($trackingCode));
}

function normalizeSteadfastStatus(?string $status): string {
    $s = strtolower(trim((string)$status));
    if ($s === '') return 'pending';
    return preg_replace('/[^a-z0-9_]/', '_', $s) ?: 'pending';
}

function syncOrderStatusWithCourier(
    PDO $db,
    array $order,
    ?string $consignmentId,
    ?string $trackingCode,
    string $courierStatus,
    string $actor = 'admin'
): ?string {
    $normalizedCourier = normalizeSteadfastStatus($courierStatus);
    $currentInternal = strtolower((string)($order['order_status'] ?? 'pending'));
    $nextInternal = null;

    if ($normalizedCourier === 'delivered') {
        if ($currentInternal !== 'delivered' && $currentInternal !== 'cancelled') {
            $nextInternal = 'delivered';
        }
    } elseif ($normalizedCourier === 'cancelled') {
        if ($currentInternal !== 'delivered' && $currentInternal !== 'cancelled') {
            $nextInternal = 'cancelled';
        }
    } elseif (in_array($normalizedCourier, [
        'in_review',
        'pending',
        'hold',
        'partial_delivered',
        'partial_delivered_approval_pending',
        'delivered_approval_pending',
        'unknown_approval_pending',
    ], true)) {
        if (in_array($currentInternal, ['pending', 'confirmed', 'processing'], true)) {
            $nextInternal = 'shipped';
        }
    }

    $preferredTracking = trim((string)($trackingCode ?: $consignmentId ?: ''));
    $currentTracking = trim((string)($order['tracking_number'] ?? ''));
    $trackingToSave = ($preferredTracking !== '' && $preferredTracking !== $currentTracking) ? $preferredTracking : null;

    if ($nextInternal !== null || $trackingToSave !== null) {
        $stmt = $db->prepare("
            UPDATE orders
            SET order_status = COALESCE(?, order_status),
                tracking_number = COALESCE(?, tracking_number)
            WHERE id = ?
        ");
        $stmt->execute([$nextInternal, $trackingToSave, $order['id']]);
    }

    if ($nextInternal !== null && $nextInternal !== $currentInternal) {
        $hist = $db->prepare("
            INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by)
            VALUES (?, ?, ?, ?, ?)
        ");
        $hist->execute([
            $order['id'],
            $currentInternal,
            $nextInternal,
            "Synchronized from Steadfast courier status: {$normalizedCourier}" . ($consignmentId ? " (CID: {$consignmentId})" : ''),
            $actor,
        ]);
    }

    return $nextInternal;
}
