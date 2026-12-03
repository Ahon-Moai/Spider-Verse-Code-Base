<?php
/**
 * Admin Orders Management REST Endpoint
 */

require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../inventory_helpers.php';

sendCorsAndHeaders();
$admin = requireAdminAuth();

$db = Database::getConnection();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

function normalizeOrderPaymentFields(array $row): array {
    $rawType = $row['order_type'] ?? 'standard';
    $orderType = in_array($rawType, ['standard', 'booking', 'full_payment'], true) ? $rawType : 'standard';
    $total = (float)($row['total_amount'] ?? 0);
    $deliveryFee = (float)($row['delivery_fee'] ?? 0);
    if ($orderType === 'full_payment') {
        $advPct = isset($row['advance_percentage']) && (float)$row['advance_percentage'] > 0 ? (float)$row['advance_percentage'] : 100.0;
        $advance = isset($row['advance_amount']) && $row['advance_amount'] !== null
            ? max(0.00, (float)$row['advance_amount'])
            : $total;
    } elseif ($orderType === 'booking') {
        $advPct = isset($row['advance_percentage']) && (float)$row['advance_percentage'] > 0 ? (float)$row['advance_percentage'] : 30.0;
        $advance = isset($row['advance_amount']) && $row['advance_amount'] !== null
            ? max(0.00, (float)$row['advance_amount'])
            : round($total * 0.30, 2);
    } else {
        $advPct = 0.0;
        $advance = isset($row['advance_amount']) && $row['advance_amount'] !== null
            ? max(0.00, (float)$row['advance_amount'])
            : max(0.00, $deliveryFee);
    }
    $remaining = isset($row['remaining_cod_amount']) && $row['remaining_cod_amount'] !== null
        ? max(0.00, (float)$row['remaining_cod_amount'])
        : max(0.00, $total - $advance);

    $row['order_type'] = $orderType;
    $row['advance_percentage'] = $advPct;
    $row['advance_amount'] = $advance;
    $row['remaining_cod_amount'] = $remaining;
    $row['payment_verification_status'] = $row['payment_verification_status'] ?: 'pending_verification';
    return $row;
}

if ($method === 'GET') {
    $id = $_GET['id'] ?? null;
    $statusFilter = $_GET['status'] ?? null;
    $verificationFilter = $_GET['verification_status'] ?? null;
    $orderTypeFilter = $_GET['order_type'] ?? null;
    $search = $_GET['search'] ?? null;

    if ($id) {
        $stmt = $db->prepare("
            SELECT o.*,
                   s.id AS steadfast_shipment_id,
                   s.consignment_id AS steadfast_consignment_id,
                   s.tracking_code AS steadfast_tracking_code,
                   s.courier_status AS steadfast_courier_status,
                   s.submission_status AS steadfast_submission_status,
                   s.submitted_at AS steadfast_submitted_at,
                   s.last_tracked_at AS steadfast_last_tracked_at,
                   s.error_message AS steadfast_error_message
            FROM orders o
            LEFT JOIN steadfast_shipments s ON s.order_id = o.id
            WHERE o.id = ? OR o.order_number = ?
            LIMIT 1
        ");
        $stmt->execute([$id, $id]);
        $order = $stmt->fetch();

        if (!$order) {
            jsonError('Order not found', 404);
        }

        $order = normalizeOrderPaymentFields($order);

        $itemsStmt = $db->prepare("SELECT * FROM order_items WHERE order_id = ?");
        $itemsStmt->execute([$order['id']]);
        $order['items'] = $itemsStmt->fetchAll();

        $historyStmt = $db->prepare("SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at DESC");
        $historyStmt->execute([$order['id']]);
        $order['history'] = $historyStmt->fetchAll();

        jsonResponse($order, 200);
    } else {
        $where = ["1=1"];
        $params = [];

        if ($statusFilter) {
            $where[] = "o.order_status = ?";
            $params[] = $statusFilter;
        }

        if ($verificationFilter) {
            $allowedVerification = ['pending_verification', 'verified', 'rejected'];
            if (in_array($verificationFilter, $allowedVerification, true)) {
                $where[] = "COALESCE(o.payment_verification_status, 'pending_verification') = ?";
                $params[] = $verificationFilter;
            }
        }

        if ($orderTypeFilter) {
            $allowedTypes = ['standard', 'booking', 'full_payment'];
            if (in_array($orderTypeFilter, $allowedTypes, true)) {
                $where[] = "COALESCE(o.order_type, 'standard') = ?";
                $params[] = $orderTypeFilter;
            }
        }

        if ($search) {
            $where[] = "(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ? OR o.transaction_ref LIKE ? OR o.sender_number LIKE ? OR s.consignment_id LIKE ? OR s.tracking_code LIKE ?)";
            $term = '%' . $search . '%';
            $params[] = $term;
            $params[] = $term;
            $params[] = $term;
            $params[] = $term;
            $params[] = $term;
            $params[] = $term;
            $params[] = $term;
        }

        $whereSql = implode(' AND ', $where);
        $sql = "
            SELECT o.*,
                   s.id AS steadfast_shipment_id,
                   s.consignment_id AS steadfast_consignment_id,
                   s.tracking_code AS steadfast_tracking_code,
                   s.courier_status AS steadfast_courier_status,
                   s.submission_status AS steadfast_submission_status,
                   s.submitted_at AS steadfast_submitted_at,
                   s.last_tracked_at AS steadfast_last_tracked_at,
                   s.error_message AS steadfast_error_message
            FROM orders o
            LEFT JOIN steadfast_shipments s ON s.order_id = o.id
            WHERE $whereSql
            ORDER BY o.created_at DESC
        ";

        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $orders = array_map('normalizeOrderPaymentFields', $stmt->fetchAll());

        if (!empty($orders)) {
            $orderIds = array_column($orders, 'id');
            $inIds = implode(',', array_fill(0, count($orderIds), '?'));
            $itemsStmt = $db->prepare("SELECT * FROM order_items WHERE order_id IN ($inIds) ORDER BY id ASC");
            $itemsStmt->execute($orderIds);
            $itemsByOrder = [];
            foreach ($itemsStmt->fetchAll() as $itRow) {
                $itemsByOrder[(int)$itRow['order_id']][] = $itRow;
            }
            foreach ($orders as &$ordRow) {
                $ordRow['items'] = $itemsByOrder[(int)$ordRow['id']] ?? [];
            }
            unset($ordRow);
        }

        jsonResponse($orders, 200);
    }

} elseif ($method === 'PUT') {
    verifyCsrfToken();
    $input = getJsonInput();
    $id = sanitizeString($_GET['id'] ?? $input['id'] ?? null);

    if (!$id) {
        jsonError('Order ID required', 400);
    }

    $newStatus = sanitizeString($input['order_status'] ?? $input['orderStatus'] ?? null);
    $trackingNumber = sanitizeString($input['tracking_number'] ?? null);
    $internalNotes = sanitizeString($input['internal_notes'] ?? null);
    $newPaymentStatus = sanitizeString($input['payment_status'] ?? $input['paymentStatus'] ?? null);
    $newVerificationStatus = sanitizeString($input['payment_verification_status'] ?? $input['paymentVerificationStatus'] ?? null);
    $rejectionReason = sanitizeString($input['payment_rejection_reason'] ?? $input['paymentRejectionReason'] ?? null);

    $allowedOrderStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
    if ($newStatus !== null && !in_array($newStatus, $allowedOrderStatuses, true)) {
        jsonError('Invalid order status', 400);
    }

    $allowedVerificationStatuses = ['pending_verification', 'verified', 'rejected'];
    if ($newVerificationStatus !== null && !in_array($newVerificationStatus, $allowedVerificationStatuses, true)) {
        jsonError('Invalid payment verification status', 400);
    }

    if ($newVerificationStatus === 'rejected' && empty(trim((string)$rejectionReason))) {
        jsonError('Please provide a rejection reason when rejecting an advance payment.', 400);
    }

    $stmt = $db->prepare("SELECT * FROM orders WHERE id = ? OR order_number = ? LIMIT 1");
    $stmt->execute([$id, $id]);
    $order = $stmt->fetch();

    if (!$order) {
        jsonError('Order not found', 404);
    }

    $oldStatus = $order['order_status'];
    $oldPaymentStatus = $order['payment_status'];
    $oldVerificationStatus = $order['payment_verification_status'] ?: 'pending_verification';

    try {
        $db->beginTransaction();

        // ML INVENTORY DEDUCTION TRIGGER:
        // Only deduct when admin confirms/processes/ships/delivers or marks payment verified/paid
        $isNowConfirmedOrPaid =
            in_array($newStatus, ['confirmed', 'processing', 'shipped', 'delivered'], true) ||
            $newPaymentStatus === 'paid' ||
            $newVerificationStatus === 'verified';
        if ($isNowConfirmedOrPaid && $oldStatus !== 'cancelled' && $newStatus !== 'cancelled') {
            deductInventoryForOrder($db, (int)$order['id'], $admin['username']);
        }

        // ML INVENTORY RESTORATION TRIGGER:
        if (($newStatus === 'cancelled' && $oldStatus !== 'cancelled') || ($newPaymentStatus === 'refunded' && $oldPaymentStatus !== 'refunded')) {
            $txType = ($newPaymentStatus === 'refunded') ? 'order_refund' : 'order_cancellation';
            restoreInventoryForOrder($db, (int)$order['id'], $txType, $admin['username']);

            if ($newStatus === 'cancelled' && $oldStatus !== 'cancelled') {
                $itemsStmt = $db->prepare("SELECT * FROM order_items WHERE order_id = ?");
                $itemsStmt->execute([$order['id']]);
                $items = $itemsStmt->fetchAll();

                $restoreVar = $db->prepare("UPDATE product_variants SET stock_qty = stock_qty + ? WHERE product_id = ? AND size = ?");
                $restoreProd = $db->prepare("UPDATE products SET inventory_qty = inventory_qty + ? WHERE id = ?");
                $logIns = $db->prepare("INSERT INTO inventory_logs (product_id, change_qty, reason, created_by) VALUES (?, ?, 'order_cancelled', ?)");

                foreach ($items as $item) {
                    $restoreVar->execute([$item['quantity'], $item['product_id'], $item['selected_size']]);
                    $restoreProd->execute([$item['quantity'], $item['product_id']]);
                    $logIns->execute([$item['product_id'], $item['quantity'], $admin['username']]);
                }
            }
        }

        // Handle manual payment verification state transitions
        $verifiedAtClause = "";
        $verificationParams = [];

        $rawOrderType = $order['order_type'] ?? 'standard';
        $isBookingOrder = ($rawOrderType === 'booking');
        $isFullPaymentOrder = ($rawOrderType === 'full_payment');

        if ($newVerificationStatus !== null) {
            if ($newVerificationStatus === 'verified') {
                if (($isBookingOrder || $isFullPaymentOrder) && $newPaymentStatus === null) {
                    $verifiedAtClause = ", payment_verification_status = ?, payment_verified_at = CURRENT_TIMESTAMP, payment_verified_by = ?, payment_rejection_reason = NULL, payment_status = 'paid'";
                } else {
                    $verifiedAtClause = ", payment_verification_status = ?, payment_verified_at = CURRENT_TIMESTAMP, payment_verified_by = ?, payment_rejection_reason = NULL";
                }
                $verificationParams = ['verified', $admin['username']];
            } elseif ($newVerificationStatus === 'rejected') {
                $verifiedAtClause = ", payment_verification_status = ?, payment_verified_at = CURRENT_TIMESTAMP, payment_verified_by = ?, payment_rejection_reason = ?, payment_status = 'unpaid'";
                $verificationParams = ['rejected', $admin['username'], trim((string)$rejectionReason)];
            } else {
                $verifiedAtClause = ", payment_verification_status = ?, payment_verified_at = NULL, payment_verified_by = NULL, payment_rejection_reason = NULL, payment_status = 'unpaid'";
                $verificationParams = ['pending_verification'];
            }
        }

        $upSql = "UPDATE orders SET order_status = COALESCE(?, order_status), payment_status = COALESCE(?, payment_status), tracking_number = COALESCE(?, tracking_number), internal_notes = COALESCE(?, internal_notes){$verifiedAtClause} WHERE id = ?";
        $upParams = array_merge(
            [$newStatus, $newPaymentStatus, $trackingNumber, $internalNotes],
            $verificationParams,
            [$order['id']]
        );
        $upStmt = $db->prepare($upSql);
        $upStmt->execute($upParams);

        // Insert history record if fulfillment status changed
        if ($newStatus && $newStatus !== $oldStatus) {
            $hist = $db->prepare("INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?, ?, ?, ?, ?)");
            $hist->execute([$order['id'], $oldStatus, $newStatus, "Status updated by admin", $admin['username']]);
        }

        // Insert history & audit record if payment verification changed
        if ($newVerificationStatus && $newVerificationStatus !== $oldVerificationStatus) {
            $advVal = isset($order['advance_amount']) && $order['advance_amount'] !== null
                ? (float)$order['advance_amount']
                : ($isFullPaymentOrder
                    ? (float)$order['total_amount']
                    : ($isBookingOrder ? round((float)$order['total_amount'] * 0.30, 2) : (float)($order['delivery_fee'] ?? 0)));
            $advLabel = '৳' . number_format($advVal, 0);
            $prefix = $isFullPaymentOrder
                ? '100% Full payment'
                : ($isBookingOrder ? 'Booking 30% advance payment' : 'Advance payment');
            $vNote = $newVerificationStatus === 'verified'
                ? "{$prefix} ({$advLabel}) manually verified by {$admin['username']}"
                : ($newVerificationStatus === 'rejected'
                    ? "{$prefix} rejected by {$admin['username']}: {$rejectionReason}"
                    : "{$prefix} reset to Pending Verification by {$admin['username']}");

            $histV = $db->prepare("INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?, ?, ?, ?, ?)");
            $histV->execute([$order['id'], $oldVerificationStatus, $newVerificationStatus, $vNote, $admin['username']]);

            $logStmt = $db->prepare("INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES (?, 'verify_payment', 'orders', ?, ?)");
            $logStmt->execute([$admin['id'], $order['id'], "Updated order #{$order['order_number']} advance verification to {$newVerificationStatus}"]);
        } else {
            $logStmt = $db->prepare("INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES (?, 'update_order', 'orders', ?, ?)");
            $logStmt->execute([$admin['id'], $order['id'], "Updated order #{$order['order_number']}"]);
        }

        $db->commit();

        // Return refreshed order object
        $refreshStmt = $db->prepare("
            SELECT o.*,
                   s.id AS steadfast_shipment_id,
                   s.consignment_id AS steadfast_consignment_id,
                   s.tracking_code AS steadfast_tracking_code,
                   s.courier_status AS steadfast_courier_status,
                   s.submission_status AS steadfast_submission_status,
                   s.submitted_at AS steadfast_submitted_at,
                   s.last_tracked_at AS steadfast_last_tracked_at,
                   s.error_message AS steadfast_error_message
            FROM orders o
            LEFT JOIN steadfast_shipments s ON s.order_id = o.id
            WHERE o.id = ?
            LIMIT 1
        ");
        $refreshStmt->execute([$order['id']]);
        $updatedOrder = normalizeOrderPaymentFields($refreshStmt->fetch());

        jsonResponse($updatedOrder, 200, 'Order updated successfully');

    } catch (\Exception $e) {
        if ($db->inTransaction()) $db->rollBack();
        jsonError('Failed to update order. Please try again.', 500);
    }

} else {
    jsonError('Method not allowed', 405);
}
