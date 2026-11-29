<?php
/**
 * Admin Steadfast Courier Integration Endpoint
 *
 * Actions:
 *   GET  /api/admin/steadfast.php
 *        -> Lists courier config status, submission history, and eligible orders
 *   POST /api/admin/steadfast.php
 *        -> action=send_single { order_id }
 *        -> action=send_bulk   { order_ids: number[] }
 *        -> action=sync_status { shipment_id?, order_id?, sync_all? }
 */

require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../steadfast_client.php';

sendCorsAndHeaders();
$admin = requireAdminAuth();

$db = Database::getConnection();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

function upsertSteadfastShipment(PDO $db, array $data): array {
    $stmt = $db->prepare("SELECT id, attempt_count FROM steadfast_shipments WHERE order_id = ? OR invoice = ? LIMIT 1");
    $stmt->execute([$data['order_id'], $data['invoice']]);
    $existing = $stmt->fetch();

    if ($existing) {
        $nextAttempt = ((int)$existing['attempt_count']) + ($data['increment_attempt'] ? 1 : 0);
        $up = $db->prepare("
            UPDATE steadfast_shipments
            SET order_id = ?,
                order_number = ?,
                invoice = ?,
                consignment_id = COALESCE(?, consignment_id),
                tracking_code = COALESCE(?, tracking_code),
                courier_status = ?,
                submission_status = ?,
                recipient_name = ?,
                recipient_phone = ?,
                recipient_address = ?,
                cod_amount = ?,
                note = ?,
                attempt_count = ?,
                api_response = ?,
                error_message = ?,
                submitted_by = ?,
                submitted_at = COALESCE(?, submitted_at),
                last_tracked_at = COALESCE(?, last_tracked_at),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        ");
        $up->execute([
            $data['order_id'],
            $data['order_number'],
            $data['invoice'],
            $data['consignment_id'],
            $data['tracking_code'],
            $data['courier_status'],
            $data['submission_status'],
            $data['recipient_name'],
            $data['recipient_phone'],
            $data['recipient_address'],
            $data['cod_amount'],
            $data['note'],
            $nextAttempt,
            $data['api_response'],
            $data['error_message'],
            $data['submitted_by'],
            $data['submitted_at'],
            $data['last_tracked_at'],
            $existing['id'],
        ]);
        $rowId = (int)$existing['id'];
    } else {
        $ins = $db->prepare("
            INSERT INTO steadfast_shipments (
                order_id, order_number, invoice, consignment_id, tracking_code,
                courier_status, submission_status, recipient_name, recipient_phone,
                recipient_address, cod_amount, note, attempt_count, api_response,
                error_message, submitted_by, submitted_at, last_tracked_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
        ");
        $ins->execute([
            $data['order_id'],
            $data['order_number'],
            $data['invoice'],
            $data['consignment_id'],
            $data['tracking_code'],
            $data['courier_status'],
            $data['submission_status'],
            $data['recipient_name'],
            $data['recipient_phone'],
            $data['recipient_address'],
            $data['cod_amount'],
            $data['note'],
            $data['api_response'],
            $data['error_message'],
            $data['submitted_by'],
            $data['submitted_at'],
            $data['last_tracked_at'],
        ]);
        $rowId = (int)$db->lastInsertId();
    }

    $fetch = $db->prepare("SELECT * FROM steadfast_shipments WHERE id = ? LIMIT 1");
    $fetch->execute([$rowId]);
    return $fetch->fetch() ?: [];
}

function getOrderWithItems(PDO $db, int $orderId): ?array {
    $stmt = $db->prepare("SELECT * FROM orders WHERE id = ? LIMIT 1");
    $stmt->execute([$orderId]);
    $order = $stmt->fetch();
    if (!$order) return null;

    $itemsStmt = $db->prepare("SELECT * FROM order_items WHERE order_id = ?");
    $itemsStmt->execute([$order['id']]);
    $order['items'] = $itemsStmt->fetchAll() ?: [];
    return $order;
}

if ($method === 'GET') {
    $submissionFilter = trim((string)($_GET['submission_status'] ?? ''));
    $courierFilter = trim((string)($_GET['courier_status'] ?? ''));
    $search = trim((string)($_GET['search'] ?? ''));
    $orderIdFilter = isset($_GET['order_id']) ? (int)$_GET['order_id'] : 0;

    $cfg = getSteadfastConfig();

    // 1. Shipments / Courier Submission History
    $where = ["1=1"];
    $params = [];
    if ($orderIdFilter > 0) {
        $where[] = "s.order_id = ?";
        $params[] = $orderIdFilter;
    }
    if (in_array($submissionFilter, ['pending', 'submitted', 'failed'], true)) {
        $where[] = "s.submission_status = ?";
        $params[] = $submissionFilter;
    }
    if ($courierFilter !== '') {
        $where[] = "s.courier_status = ?";
        $params[] = $courierFilter;
    }
    if ($search !== '') {
        $where[] = "(s.order_number LIKE ? OR s.consignment_id LIKE ? OR s.tracking_code LIKE ? OR s.recipient_name LIKE ? OR s.recipient_phone LIKE ?)";
        $term = '%' . $search . '%';
        $params[] = $term;
        $params[] = $term;
        $params[] = $term;
        $params[] = $term;
        $params[] = $term;
    }

    $whereSql = implode(' AND ', $where);
    $shipStmt = $db->prepare("
        SELECT s.*,
               o.order_status AS internal_order_status,
               o.order_type,
               o.total_amount,
               o.advance_amount,
               o.remaining_cod_amount,
               o.payment_verification_status,
               o.city_zone
        FROM steadfast_shipments s
        LEFT JOIN orders o ON o.id = s.order_id
        WHERE {$whereSql}
        ORDER BY COALESCE(s.submitted_at, s.updated_at, s.created_at) DESC, s.id DESC
    ");
    $shipStmt->execute($params);
    $shipments = $shipStmt->fetchAll() ?: [];

    // 2. Eligible Orders (not yet submitted with consignment_id, and not cancelled)
    $eligWhere = [
        "o.order_status != 'cancelled'",
        "(s.id IS NULL OR s.submission_status != 'submitted' OR s.consignment_id IS NULL OR s.consignment_id = '')",
    ];
    $eligParams = [];
    if ($search !== '') {
        $eligWhere[] = "(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ?)";
        $term = '%' . $search . '%';
        $eligParams[] = $term;
        $eligParams[] = $term;
        $eligParams[] = $term;
    }
    $eligSql = implode(' AND ', $eligWhere);
    $eligStmt = $db->prepare("
        SELECT o.id, o.order_number, o.order_type, o.customer_name, o.customer_phone,
               o.shipping_address, o.city_zone, o.total_amount, o.delivery_fee,
               o.advance_amount, o.remaining_cod_amount, o.payment_verification_status,
               o.order_status, o.payment_note, o.created_at,
               s.id AS shipment_id, s.submission_status, s.error_message, s.attempt_count
        FROM orders o
        LEFT JOIN steadfast_shipments s ON s.order_id = o.id
        WHERE {$eligSql}
        ORDER BY o.created_at DESC
    ");
    $eligStmt->execute($eligParams);
    $eligibleRaw = $eligStmt->fetchAll() ?: [];

    $eligibleOrders = [];
    foreach ($eligibleRaw as $row) {
        $phoneCheck = normalizeSteadfastPhone($row['customer_phone'] ?? '');
        $row['customer_name'] = steadfastDecodeText($row['customer_name'] ?? '');
        $row['shipping_address'] = steadfastDecodeText($row['shipping_address'] ?? '');
        $row['calculated_cod_amount'] = calculateOrderCodAmount($row);
        $row['phone_valid'] = $phoneCheck['valid'];
        $row['normalized_phone'] = $phoneCheck['phone'];
        $row['phone_error'] = $phoneCheck['error'];
        $eligibleOrders[] = $row;
    }

    jsonResponse([
        'config' => [
            'configured' => $cfg['configured'],
            'base_url' => $cfg['base_url'],
        ],
        'shipments' => $shipments,
        'eligible_orders' => $eligibleOrders,
    ], 200);

} elseif ($method === 'POST') {
    verifyCsrfToken();
    $input = getJsonInput();
    $action = trim((string)($input['action'] ?? $_GET['action'] ?? ''));

    if ($action === 'send_single') {
        $orderId = (int)($input['order_id'] ?? 0);
        if ($orderId <= 0) {
            jsonError('Valid order_id is required.', 400);
        }

        $order = getOrderWithItems($db, $orderId);
        if (!$order) {
            jsonError('Order not found.', 404);
        }

        if (($order['order_status'] ?? '') === 'cancelled') {
            jsonError('Cancelled orders cannot be submitted to Steadfast.', 400);
        }

        // Duplicate consignment check
        $dupStmt = $db->prepare("SELECT * FROM steadfast_shipments WHERE order_id = ? OR invoice = ? LIMIT 1");
        $dupStmt->execute([$order['id'], $order['order_number']]);
        $existing = $dupStmt->fetch();
        if ($existing && $existing['submission_status'] === 'submitted' && !empty($existing['consignment_id'])) {
            jsonError(
                "Duplicate prevented: Order #{$order['order_number']} is already submitted to Steadfast (Consignment ID: {$existing['consignment_id']}).",
                409
            );
        }

        $built = buildSteadfastOrderPayload($order, $order['items']);
        $payload = $built['payload'];

        if (!$built['valid']) {
            $errText = implode(' ', $built['errors']);
            $saved = upsertSteadfastShipment($db, [
                'order_id' => (int)$order['id'],
                'order_number' => $order['order_number'],
                'invoice' => $order['order_number'],
                'consignment_id' => null,
                'tracking_code' => null,
                'courier_status' => 'failed',
                'submission_status' => 'failed',
                'recipient_name' => $payload['recipient_name'] ?: ($order['customer_name'] ?? ''),
                'recipient_phone' => $payload['recipient_phone'] ?: ($order['customer_phone'] ?? ''),
                'recipient_address' => $payload['recipient_address'] ?: ($order['shipping_address'] ?? ''),
                'cod_amount' => $payload['cod_amount'],
                'note' => $payload['note'],
                'increment_attempt' => $existing ? true : false,
                'api_response' => null,
                'error_message' => $errText,
                'submitted_by' => $admin['username'],
                'submitted_at' => null,
                'last_tracked_at' => null,
            ]);
            jsonError($errText, 422, ['shipment' => $saved]);
        }

        $apiRes = steadfastCreateOrder($payload);
        $nowSql = date('Y-m-d H:i:s');

        if ($apiRes['ok'] && !empty($apiRes['data']['consignment']['consignment_id'])) {
            $c = $apiRes['data']['consignment'];
            $consignmentId = (string)$c['consignment_id'];
            $trackingCode = isset($c['tracking_code']) ? (string)$c['tracking_code'] : null;
            $courierStatus = normalizeSteadfastStatus($c['status'] ?? 'in_review');

            $saved = upsertSteadfastShipment($db, [
                'order_id' => (int)$order['id'],
                'order_number' => $order['order_number'],
                'invoice' => $payload['invoice'],
                'consignment_id' => $consignmentId,
                'tracking_code' => $trackingCode,
                'courier_status' => $courierStatus,
                'submission_status' => 'submitted',
                'recipient_name' => $payload['recipient_name'],
                'recipient_phone' => $payload['recipient_phone'],
                'recipient_address' => $payload['recipient_address'],
                'cod_amount' => $payload['cod_amount'],
                'note' => $payload['note'],
                'increment_attempt' => $existing ? true : false,
                'api_response' => $apiRes['raw'],
                'error_message' => null,
                'submitted_by' => $admin['username'],
                'submitted_at' => $nowSql,
                'last_tracked_at' => $nowSql,
            ]);

            $newInternalStatus = syncOrderStatusWithCourier(
                $db,
                $order,
                $consignmentId,
                $trackingCode,
                $courierStatus,
                $admin['username']
            );

            $log = $db->prepare("INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES (?, 'steadfast_create', 'orders', ?, ?)");
            $log->execute([
                $admin['id'],
                $order['id'],
                "Submitted order #{$order['order_number']} to Steadfast (CID: {$consignmentId}, Tracking: {$trackingCode})",
            ]);

            jsonResponse([
                'shipment' => $saved,
                'order_status' => $newInternalStatus ?: $order['order_status'],
            ], 200, "Order #{$order['order_number']} submitted to Steadfast (CID: {$consignmentId}).");
        } else {
            $errText = $apiRes['error'] ?: 'Steadfast API failed to create consignment.';
            $saved = upsertSteadfastShipment($db, [
                'order_id' => (int)$order['id'],
                'order_number' => $order['order_number'],
                'invoice' => $payload['invoice'],
                'consignment_id' => null,
                'tracking_code' => null,
                'courier_status' => 'failed',
                'submission_status' => 'failed',
                'recipient_name' => $payload['recipient_name'],
                'recipient_phone' => $payload['recipient_phone'],
                'recipient_address' => $payload['recipient_address'],
                'cod_amount' => $payload['cod_amount'],
                'note' => $payload['note'],
                'increment_attempt' => $existing ? true : false,
                'api_response' => $apiRes['raw'],
                'error_message' => $errText,
                'submitted_by' => $admin['username'],
                'submitted_at' => null,
                'last_tracked_at' => null,
            ]);

            jsonError($errText, ($apiRes['http_code'] >= 400 && $apiRes['http_code'] < 600) ? $apiRes['http_code'] : 502, [
                'shipment' => $saved,
            ]);
        }

    } elseif ($action === 'send_bulk') {
        $rawIds = $input['order_ids'] ?? [];
        if (!is_array($rawIds) || empty($rawIds)) {
            jsonError('Select at least one order for bulk submission.', 400);
        }

        $orderIds = array_values(array_unique(array_filter(array_map('intval', $rawIds), fn($v) => $v > 0)));
        if (empty($orderIds)) {
            jsonError('No valid order IDs provided.', 400);
        }
        if (count($orderIds) > 500) {
            jsonError('Steadfast bulk submission supports up to 500 orders per batch.', 400);
        }

        $cfg = getSteadfastConfig();
        if (!$cfg['configured']) {
            jsonError('Steadfast API credentials are not configured on the server (.env or config.local.php).', 503);
        }

        $results = [];
        $queuedOrders = [];
        $queuedPayloads = [];
        $existingMap = [];

        foreach ($orderIds as $oid) {
            $order = getOrderWithItems($db, $oid);
            if (!$order) {
                $results[] = [
                    'order_id' => $oid,
                    'order_number' => (string)$oid,
                    'status' => 'failed',
                    'consignment_id' => null,
                    'tracking_code' => null,
                    'error' => 'Order not found.',
                ];
                continue;
            }

            if (($order['order_status'] ?? '') === 'cancelled') {
                $results[] = [
                    'order_id' => (int)$order['id'],
                    'order_number' => $order['order_number'],
                    'status' => 'failed',
                    'consignment_id' => null,
                    'tracking_code' => null,
                    'error' => 'Cancelled orders cannot be sent to Steadfast.',
                ];
                continue;
            }

            $dupStmt = $db->prepare("SELECT * FROM steadfast_shipments WHERE order_id = ? OR invoice = ? LIMIT 1");
            $dupStmt->execute([$order['id'], $order['order_number']]);
            $existing = $dupStmt->fetch();

            if ($existing && $existing['submission_status'] === 'submitted' && !empty($existing['consignment_id'])) {
                $results[] = [
                    'order_id' => (int)$order['id'],
                    'order_number' => $order['order_number'],
                    'status' => 'failed',
                    'consignment_id' => $existing['consignment_id'],
                    'tracking_code' => $existing['tracking_code'],
                    'error' => "Duplicate prevented: already submitted (CID: {$existing['consignment_id']}).",
                ];
                continue;
            }

            $built = buildSteadfastOrderPayload($order, $order['items']);
            $payload = $built['payload'];

            if (!$built['valid']) {
                $errText = implode(' ', $built['errors']);
                upsertSteadfastShipment($db, [
                    'order_id' => (int)$order['id'],
                    'order_number' => $order['order_number'],
                    'invoice' => $order['order_number'],
                    'consignment_id' => null,
                    'tracking_code' => null,
                    'courier_status' => 'failed',
                    'submission_status' => 'failed',
                    'recipient_name' => $payload['recipient_name'] ?: ($order['customer_name'] ?? ''),
                    'recipient_phone' => $payload['recipient_phone'] ?: ($order['customer_phone'] ?? ''),
                    'recipient_address' => $payload['recipient_address'] ?: ($order['shipping_address'] ?? ''),
                    'cod_amount' => $payload['cod_amount'],
                    'note' => $payload['note'],
                    'increment_attempt' => $existing ? true : false,
                    'api_response' => null,
                    'error_message' => $errText,
                    'submitted_by' => $admin['username'],
                    'submitted_at' => null,
                    'last_tracked_at' => null,
                ]);
                $results[] = [
                    'order_id' => (int)$order['id'],
                    'order_number' => $order['order_number'],
                    'status' => 'failed',
                    'consignment_id' => null,
                    'tracking_code' => null,
                    'error' => $errText,
                ];
                continue;
            }

            $queuedOrders[$payload['invoice']] = $order;
            $queuedPayloads[$payload['invoice']] = $payload;
            $existingMap[$payload['invoice']] = $existing;
        }

        if (!empty($queuedPayloads)) {
            $bulkRes = steadfastCreateBulkOrders(array_values($queuedPayloads));
            $nowSql = date('Y-m-d H:i:s');

            $returnedItems = [];
            if (!empty($bulkRes['data']['data']) && is_array($bulkRes['data']['data'])) {
                $returnedItems = $bulkRes['data']['data'];
            } elseif (!empty($bulkRes['data']) && is_array($bulkRes['data']) && isset($bulkRes['data'][0])) {
                $returnedItems = $bulkRes['data'];
            }

            $handledInvoices = [];

            foreach ($returnedItems as $item) {
                $inv = (string)($item['invoice'] ?? '');
                if ($inv === '' || !isset($queuedOrders[$inv])) continue;

                $handledInvoices[$inv] = true;
                $order = $queuedOrders[$inv];
                $payload = $queuedPayloads[$inv];
                $existing = $existingMap[$inv] ?? null;

                $itemConsignment = !empty($item['consignment_id']) ? (string)$item['consignment_id'] : null;
                $itemTracking = !empty($item['tracking_code']) ? (string)$item['tracking_code'] : null;
                $itemStatusRaw = strtolower((string)($item['status'] ?? ''));

                if ($itemConsignment !== null && $itemStatusRaw !== 'error') {
                    $courierStatus = normalizeSteadfastStatus($item['status'] ?? 'in_review');
                    upsertSteadfastShipment($db, [
                        'order_id' => (int)$order['id'],
                        'order_number' => $order['order_number'],
                        'invoice' => $inv,
                        'consignment_id' => $itemConsignment,
                        'tracking_code' => $itemTracking,
                        'courier_status' => $courierStatus,
                        'submission_status' => 'submitted',
                        'recipient_name' => $payload['recipient_name'],
                        'recipient_phone' => $payload['recipient_phone'],
                        'recipient_address' => $payload['recipient_address'],
                        'cod_amount' => $payload['cod_amount'],
                        'note' => $payload['note'],
                        'increment_attempt' => $existing ? true : false,
                        'api_response' => json_encode($item, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                        'error_message' => null,
                        'submitted_by' => $admin['username'],
                        'submitted_at' => $nowSql,
                        'last_tracked_at' => $nowSql,
                    ]);

                    syncOrderStatusWithCourier(
                        $db,
                        $order,
                        $itemConsignment,
                        $itemTracking,
                        $courierStatus,
                        $admin['username']
                    );

                    $results[] = [
                        'order_id' => (int)$order['id'],
                        'order_number' => $order['order_number'],
                        'status' => 'submitted',
                        'consignment_id' => $itemConsignment,
                        'tracking_code' => $itemTracking,
                        'courier_status' => $courierStatus,
                        'error' => null,
                    ];
                } else {
                    $errText = (string)($item['error'] ?? $item['message'] ?? $bulkRes['error'] ?? 'Bulk item submission failed.');
                    upsertSteadfastShipment($db, [
                        'order_id' => (int)$order['id'],
                        'order_number' => $order['order_number'],
                        'invoice' => $inv,
                        'consignment_id' => null,
                        'tracking_code' => null,
                        'courier_status' => 'failed',
                        'submission_status' => 'failed',
                        'recipient_name' => $payload['recipient_name'],
                        'recipient_phone' => $payload['recipient_phone'],
                        'recipient_address' => $payload['recipient_address'],
                        'cod_amount' => $payload['cod_amount'],
                        'note' => $payload['note'],
                        'increment_attempt' => $existing ? true : false,
                        'api_response' => json_encode($item, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                        'error_message' => $errText,
                        'submitted_by' => $admin['username'],
                        'submitted_at' => null,
                        'last_tracked_at' => null,
                    ]);

                    $results[] = [
                        'order_id' => (int)$order['id'],
                        'order_number' => $order['order_number'],
                        'status' => 'failed',
                        'consignment_id' => null,
                        'tracking_code' => null,
                        'error' => $errText,
                    ];
                }
            }

            // Any queued order not present in returned items
            foreach ($queuedOrders as $inv => $order) {
                if (isset($handledInvoices[$inv])) continue;
                $payload = $queuedPayloads[$inv];
                $existing = $existingMap[$inv] ?? null;
                $errText = $bulkRes['error'] ?: 'Steadfast bulk API did not return a consignment for this order.';

                upsertSteadfastShipment($db, [
                    'order_id' => (int)$order['id'],
                    'order_number' => $order['order_number'],
                    'invoice' => $inv,
                    'consignment_id' => null,
                    'tracking_code' => null,
                    'courier_status' => 'failed',
                    'submission_status' => 'failed',
                    'recipient_name' => $payload['recipient_name'],
                    'recipient_phone' => $payload['recipient_phone'],
                    'recipient_address' => $payload['recipient_address'],
                    'cod_amount' => $payload['cod_amount'],
                    'note' => $payload['note'],
                    'increment_attempt' => $existing ? true : false,
                    'api_response' => $bulkRes['raw'],
                    'error_message' => $errText,
                    'submitted_by' => $admin['username'],
                    'submitted_at' => null,
                    'last_tracked_at' => null,
                ]);

                $results[] = [
                    'order_id' => (int)$order['id'],
                    'order_number' => $order['order_number'],
                    'status' => 'failed',
                    'consignment_id' => null,
                    'tracking_code' => null,
                    'error' => $errText,
                ];
            }
        }

        $successCount = count(array_filter($results, fn($r) => $r['status'] === 'submitted'));
        $failedCount = count(array_filter($results, fn($r) => $r['status'] === 'failed'));

        $log = $db->prepare("INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES (?, 'steadfast_bulk', 'orders', 0, ?)");
        $log->execute([
            $admin['id'],
            "Steadfast bulk submit: {$successCount} succeeded, {$failedCount} failed out of " . count($orderIds) . " requested.",
        ]);

        jsonResponse([
            'total_requested' => count($orderIds),
            'success_count' => $successCount,
            'failed_count' => $failedCount,
            'results' => $results,
        ], 200, "Bulk submission finished: {$successCount} succeeded, {$failedCount} failed.");

    } elseif ($action === 'sync_status') {
        $shipmentId = isset($input['shipment_id']) ? (int)$input['shipment_id'] : 0;
        $orderId = isset($input['order_id']) ? (int)$input['order_id'] : 0;
        $syncAll = !empty($input['sync_all']);

        $cfg = getSteadfastConfig();
        if (!$cfg['configured']) {
            jsonError('Steadfast API credentials are not configured on the server (.env or config.local.php).', 503);
        }

        if ($shipmentId > 0) {
            $stmt = $db->prepare("SELECT * FROM steadfast_shipments WHERE id = ? AND submission_status = 'submitted' LIMIT 1");
            $stmt->execute([$shipmentId]);
            $targets = $stmt->fetchAll() ?: [];
        } elseif ($orderId > 0) {
            $stmt = $db->prepare("SELECT * FROM steadfast_shipments WHERE order_id = ? AND submission_status = 'submitted' LIMIT 1");
            $stmt->execute([$orderId]);
            $targets = $stmt->fetchAll() ?: [];
        } elseif ($syncAll) {
            $stmt = $db->prepare("
                SELECT * FROM steadfast_shipments
                WHERE submission_status = 'submitted'
                  AND COALESCE(courier_status, '') NOT IN ('delivered', 'cancelled')
                ORDER BY COALESCE(last_tracked_at, submitted_at, created_at) ASC
                LIMIT 50
            ");
            $stmt->execute();
            $targets = $stmt->fetchAll() ?: [];
        } else {
            jsonError('Specify shipment_id, order_id, or sync_all=true.', 400);
        }

        if (empty($targets)) {
            jsonResponse([
                'synced_count' => 0,
                'failed_count' => 0,
                'results' => [],
            ], 200, 'No active submitted shipments needed tracking sync.');
        }

        $results = [];
        $syncedCount = 0;
        $failedCount = 0;

        foreach ($targets as $ship) {
            $res = null;
            if (!empty($ship['consignment_id'])) {
                $res = steadfastGetStatusByCid((string)$ship['consignment_id']);
            } elseif (!empty($ship['tracking_code'])) {
                $res = steadfastGetStatusByTrackingCode((string)$ship['tracking_code']);
            } elseif (!empty($ship['invoice'])) {
                $res = steadfastGetStatusByInvoice((string)$ship['invoice']);
            }

            if ($res && $res['ok'] && isset($res['data']['delivery_status'])) {
                $newCourierStatus = normalizeSteadfastStatus((string)$res['data']['delivery_status']);
                $up = $db->prepare("
                    UPDATE steadfast_shipments
                    SET courier_status = ?,
                        last_tracked_at = CURRENT_TIMESTAMP,
                        api_response = ?,
                        error_message = NULL,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                ");
                $up->execute([$newCourierStatus, $res['raw'], $ship['id']]);

                $ordStmt = $db->prepare("SELECT * FROM orders WHERE id = ? LIMIT 1");
                $ordStmt->execute([$ship['order_id']]);
                $order = $ordStmt->fetch();
                $internalStatus = null;
                if ($order) {
                    $internalStatus = syncOrderStatusWithCourier(
                        $db,
                        $order,
                        $ship['consignment_id'],
                        $ship['tracking_code'],
                        $newCourierStatus,
                        $admin['username']
                    );
                }

                $syncedCount++;
                $results[] = [
                    'shipment_id' => (int)$ship['id'],
                    'order_id' => (int)$ship['order_id'],
                    'order_number' => $ship['order_number'],
                    'consignment_id' => $ship['consignment_id'],
                    'courier_status' => $newCourierStatus,
                    'internal_order_status' => $internalStatus ?: ($order['order_status'] ?? null),
                    'ok' => true,
                    'error' => null,
                ];
            } else {
                $err = $res['error'] ?? 'Could not retrieve tracking status from Steadfast.';
                $up = $db->prepare("
                    UPDATE steadfast_shipments
                    SET error_message = ?,
                        api_response = COALESCE(?, api_response),
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                ");
                $up->execute([$err, $res['raw'] ?? null, $ship['id']]);
                $failedCount++;
                $results[] = [
                    'shipment_id' => (int)$ship['id'],
                    'order_id' => (int)$ship['order_id'],
                    'order_number' => $ship['order_number'],
                    'consignment_id' => $ship['consignment_id'],
                    'courier_status' => $ship['courier_status'],
                    'ok' => false,
                    'error' => $err,
                ];
            }
        }

        jsonResponse([
            'synced_count' => $syncedCount,
            'failed_count' => $failedCount,
            'results' => $results,
        ], 200, "Synced {$syncedCount} shipment(s)" . ($failedCount > 0 ? " ({$failedCount} failed)." : '.'));

    } else {
        jsonError('Invalid action parameter.', 400);
    }

} else {
    jsonError('Method not allowed', 405);
}
