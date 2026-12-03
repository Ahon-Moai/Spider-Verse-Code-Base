<?php
/**
 * Public Checkout & Order Confirmation REST Endpoint
 */

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/inventory_helpers.php';

sendCorsAndHeaders();

function isValidBangladeshPhone(string $phone): bool {
    $cleaned = preg_replace('/[\s\-()]/', '', trim($phone));
    return (bool)preg_match('/^(?:\+?88)?01[3-9][0-9]{8}$/', $cleaned);
}

function parseShippingSetting(array $settings, string $key, float $fallback, bool $emptyMeansZero = false): float {
    if (!array_key_exists($key, $settings)) {
        return $fallback;
    }
    $raw = trim((string)$settings[$key]);
    if ($raw === '' || !is_numeric($raw)) {
        return $emptyMeansZero ? 0.0 : $fallback;
    }
    return max(0.0, (float)$raw);
}

$db = Database::getConnection();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $orderNumber = sanitizeString($_GET['order_number'] ?? null);
    if (!$orderNumber) {
        jsonError('Order number required', 400);
    }

    $stmt = $db->prepare("
        SELECT
            id,
            order_number,
            order_type,
            advance_percentage,
            customer_name,
            customer_phone,
            whatsapp_number,
            customer_email,
            shipping_address,
            city_zone,
            subtotal,
            discount,
            delivery_fee,
            total_amount,
            advance_amount,
            remaining_cod_amount,
            payment_method,
            sender_number,
            payment_status,
            transaction_ref,
            payment_note,
            payment_verification_status,
            payment_rejection_reason,
            order_status,
            created_at
        FROM orders
        WHERE order_number = ?
        LIMIT 1
    ");
    $stmt->execute([$orderNumber]);
    $order = $stmt->fetch();

    if (!$order) {
        jsonError('Order not found', 404);
    }

    $rawOrderType = $order['order_type'] ?? 'standard';
    $orderType = in_array($rawOrderType, ['standard', 'booking', 'full_payment'], true) ? $rawOrderType : 'standard';
    $totalAmount = (float)($order['total_amount'] ?? 0);
    $deliveryFeeVal = (float)($order['delivery_fee'] ?? 0);
    if ($orderType === 'full_payment') {
        $advancePercentage = isset($order['advance_percentage']) && (float)$order['advance_percentage'] > 0 ? (float)$order['advance_percentage'] : 100.0;
        $advanceAmount = isset($order['advance_amount']) && $order['advance_amount'] !== null
            ? max(0.00, (float)$order['advance_amount'])
            : $totalAmount;
    } elseif ($orderType === 'booking') {
        $advancePercentage = isset($order['advance_percentage']) && (float)$order['advance_percentage'] > 0 ? (float)$order['advance_percentage'] : 30.0;
        $advanceAmount = isset($order['advance_amount']) && $order['advance_amount'] !== null
            ? max(0.00, (float)$order['advance_amount'])
            : round($totalAmount * 0.30, 2);
    } else {
        $advancePercentage = 0.0;
        $advanceAmount = isset($order['advance_amount']) && $order['advance_amount'] !== null
            ? max(0.00, (float)$order['advance_amount'])
            : max(0.00, $deliveryFeeVal);
    }
    $remainingCod = isset($order['remaining_cod_amount']) && $order['remaining_cod_amount'] !== null
        ? max(0.00, (float)$order['remaining_cod_amount'])
        : max(0.00, $totalAmount - $advanceAmount);

    $order['order_type'] = $orderType;
    $order['advance_percentage'] = $advancePercentage;
    $order['advance_amount'] = $advanceAmount;
    $order['remaining_cod_amount'] = $remainingCod;
    $order['payment_verification_status'] = $order['payment_verification_status'] ?: 'pending_verification';

    $itemStmt = $db->prepare("SELECT id, product_id, product_name, brand_name, selected_size, selected_color, chosen_size, quantity, unit_price, line_total FROM order_items WHERE order_id = ?");
    $itemStmt->execute([$order['id']]);
    $items = $itemStmt->fetchAll();

    unset($order['id']);

    jsonResponse([
        'order' => $order,
        'items' => $items
    ], 200);

} elseif ($method === 'POST') {
    $input = getJsonInput();
    $action = sanitizeString($_GET['action'] ?? $input['action'] ?? '');

    // Server-side Quote & Validation (Pricing, Delivery, Coupon, Stock, Booking / Delivery Advance)
    if ($action === 'quote') {
        $orderType = strtolower(trim((string)($input['order_type'] ?? 'standard')));
        if (!in_array($orderType, ['standard', 'booking', 'full_payment'], true)) {
            jsonError('Invalid order type.', 400);
        }

        $cityZone = sanitizeString($input['city_zone'] ?? 'outside_dhaka');
        $couponCode = sanitizeString($input['coupon_code'] ?? null);
        $itemsInput = $input['items'] ?? [];

        $setStmt = $db->query("SELECT setting_key, setting_value FROM store_settings");
        $settings = $setStmt->fetchAll(PDO::FETCH_KEY_PAIR) ?: [];

        $feeDhaka = parseShippingSetting($settings, 'shipping_fee_dhaka', 70.0);
        $feeOutside = parseShippingSetting($settings, 'shipping_fee_outside_dhaka', 130.0);
        $freeThreshold = parseShippingSetting($settings, 'free_shipping_threshold', 3000.0, true);

        $subtotal = 0.00;
        $validatedItems = [];
        $stockIssues = [];
        $hasBookableProd = false;

        if (is_array($itemsInput)) {
            foreach ($itemsInput as $item) {
                $productId = sanitizeString($item['product_id'] ?? $item['productId'] ?? null);
                $size = sanitizeString($item['selected_size'] ?? $item['selectedSize'] ?? null);
                $selectedColor = sanitizeString($item['selected_color'] ?? $item['selectedColor'] ?? '');
                $chosenSize = sanitizeString($item['chosen_size'] ?? $item['chosenSize'] ?? '');
                $qty = max(1, (int)($item['quantity'] ?? 1));

                if (!$productId || !$size) continue;

                $pStmt = $db->prepare("SELECT id, name, brand, starting_price, inventory_qty, is_bookable, color_options_json, size_options_json FROM products WHERE id = ? AND status = 'published' LIMIT 1");
                $pStmt->execute([$productId]);
                $prod = $pStmt->fetch();
                if (!$prod) continue;

                if ($selectedColor !== '') {
                    $allowedColors = json_decode($prod['color_options_json'] ?? '[]', true) ?: [];
                    foreach ($allowedColors as $cOpt) {
                        $cName = is_array($cOpt) ? ($cOpt['name'] ?? '') : (string)$cOpt;
                        if ($cName !== '' && strcasecmp(decodeHtmlString($cName, true), decodeHtmlString($selectedColor, true)) === 0) {
                            $selectedColor = $cName;
                            break;
                        }
                    }
                }
                if ($chosenSize !== '') {
                    $allowedSizes = json_decode($prod['size_options_json'] ?? '[]', true) ?: [];
                    foreach ($allowedSizes as $sOpt) {
                        $sName = is_string($sOpt) ? $sOpt : (string)($sOpt['name'] ?? $sOpt['size'] ?? '');
                        if ($sName !== '' && strcasecmp(decodeHtmlString($sName, true), decodeHtmlString($chosenSize, true)) === 0) {
                            $chosenSize = $sName;
                            break;
                        }
                    }
                }

                if (!empty($prod['is_bookable'])) {
                    $hasBookableProd = true;
                }

                $vStmt = $db->prepare("SELECT id, size, price, stock_qty FROM product_variants WHERE product_id = ? AND size = ? LIMIT 1");
                $vStmt->execute([$productId, $size]);
                $variant = $vStmt->fetch();
                if (!$variant) {
                    $allVarStmt = $db->prepare("SELECT id, size, price, stock_qty FROM product_variants WHERE product_id = ?");
                    $allVarStmt->execute([$productId]);
                    foreach ($allVarStmt->fetchAll() as $candidateVar) {
                        if (strcasecmp(decodeHtmlString($candidateVar['size'], true), decodeHtmlString($size, true)) === 0) {
                            $variant = $candidateVar;
                            break;
                        }
                    }
                }

                $unitPrice = $variant ? (float)$variant['price'] : (float)$prod['starting_price'];
                $availableStock = $variant ? (int)$variant['stock_qty'] : (int)$prod['inventory_qty'];
                $lineTotal = $unitPrice * $qty;
                $subtotal += $lineTotal;

                if ($availableStock > 0 && $qty > $availableStock) {
                    $stockIssues[] = [
                        'product_id' => $prod['id'],
                        'product_name' => $prod['name'],
                        'selected_size' => $size,
                        'requested_qty' => $qty,
                        'available_stock' => $availableStock
                    ];
                }

                $validatedItems[] = [
                    'product_id' => $prod['id'],
                    'product_name' => $prod['name'],
                    'brand_name' => $prod['brand'],
                    'selected_size' => $size,
                    'selected_color' => $selectedColor ?: null,
                    'chosen_size' => $chosenSize ?: null,
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'line_total' => $lineTotal,
                    'available_stock' => $availableStock
                ];
            }
        }

        if ($orderType === 'booking' && !empty($validatedItems) && !$hasBookableProd) {
            jsonError('30% advance payment is only available when your bag includes a Pre-Order product.', 400);
        }
        if ($orderType === 'standard' && $hasBookableProd) {
            jsonError('Cash on Delivery is not available for Pre-Order products. Please select 30% Advance or 100% Full Payment.', 400);
        }

        $isOutsideZone = in_array(strtolower($cityZone), ['outside_dhaka', 'outside_chittagong'], true);
        $deliveryFee = $isOutsideZone ? $feeOutside : $feeDhaka;
        if ($subtotal <= 0 || ($freeThreshold > 0 && $subtotal >= $freeThreshold)) {
            $deliveryFee = 0.00;
        }

        $discount = 0.00;
        $couponApplied = false;
        $appliedCode = null;
        $couponError = null;

        if ($couponCode) {
            $normalizedCode = strtoupper(trim($couponCode));
            $cStmt = $db->prepare("SELECT * FROM coupons WHERE code = ? AND is_active = 1 LIMIT 1");
            $cStmt->execute([$normalizedCode]);
            $coupon = $cStmt->fetch();

            if (!$coupon) {
                $couponError = 'Invalid or inactive coupon code.';
            } elseif (!empty($coupon['expiry_date']) && strtotime($coupon['expiry_date']) < time()) {
                $couponError = 'This coupon code has expired.';
            } elseif ($subtotal < (float)$coupon['min_spend']) {
                $minSpendFormatted = number_format((float)$coupon['min_spend'], 0);
                $couponError = "Minimum spend of ৳ {$minSpendFormatted} required for code {$normalizedCode}.";
            } else {
                if ($coupon['discount_type'] === 'percent') {
                    $discount = round(($subtotal * (float)$coupon['discount_value']) / 100, 2);
                } else {
                    $discount = min($subtotal, (float)$coupon['discount_value']);
                }
                $couponApplied = true;
                $appliedCode = $normalizedCode;
            }
        }

        $totalAmount = round(max(0, ($subtotal - $discount)) + $deliveryFee, 2);
        if ($orderType === 'full_payment') {
            $advancePercentage = 100.00;
            $advanceAmount = $totalAmount;
            $remainingCodAmount = 0.00;
        } elseif ($orderType === 'booking') {
            $advancePercentage = 30.00;
            $advanceAmount = round($totalAmount * 0.30, 2);
            $remainingCodAmount = round(max(0.00, $totalAmount - $advanceAmount), 2);
        } else {
            $advancePercentage = 0.00;
            $advanceAmount = round(min($totalAmount, max(0.00, $deliveryFee)), 2);
            $remainingCodAmount = round(max(0.00, $totalAmount - $advanceAmount), 2);
        }

        jsonResponse([
            'order_type' => $orderType,
            'advance_percentage' => $advancePercentage,
            'items' => $validatedItems,
            'subtotal' => $subtotal,
            'discount' => $discount,
            'delivery_fee' => $deliveryFee,
            'total_amount' => $totalAmount,
            'advance_amount' => $advanceAmount,
            'remaining_cod_amount' => $remainingCodAmount,
            'shipping_fee_dhaka' => $feeDhaka,
            'shipping_fee_outside_dhaka' => $feeOutside,
            'free_shipping_threshold' => $freeThreshold,
            'coupon_applied' => $couponApplied,
            'coupon_code' => $appliedCode,
            'coupon_error' => $couponError,
            'stock_issues' => $stockIssues
        ], 200);
    }

    $orderType = strtolower(trim((string)($input['order_type'] ?? 'standard')));
    if (!in_array($orderType, ['standard', 'booking', 'full_payment'], true)) {
        jsonError('Invalid order type.', 400);
    }

    $customerName = sanitizeString($input['customer_name'] ?? '');
    $customerPhone = sanitizeString($input['customer_phone'] ?? '');
    $whatsappNumber = sanitizeString($input['whatsapp_number'] ?? '');
    $customerEmail = sanitizeString($input['customer_email'] ?? '');
    $shippingAddress = sanitizeString($input['shipping_address'] ?? '');
    $cityZone = sanitizeString($input['city_zone'] ?? 'outside_dhaka'); // outside_dhaka | inside_dhaka
    $couponCode = sanitizeString($input['coupon_code'] ?? null);
    $itemsInput = $input['items'] ?? [];

    // Advance payment verification fields
    $rawPaymentMethod = strtolower(trim((string)($input['payment_method'] ?? '')));
    $paymentMethod = in_array($rawPaymentMethod, ['bkash', 'nagad', 'bank_transfer', 'cod'], true) ? $rawPaymentMethod : '';
    $senderNumber = sanitizeString($input['sender_number'] ?? '');
    $transactionRef = sanitizeString($input['transaction_id'] ?? $input['transaction_ref'] ?? '');
    $paymentNote = sanitizeString($input['payment_note'] ?? '');
    $idempotencyKey = sanitizeString($input['idempotency_key'] ?? '');
    if ($idempotencyKey) {
        $idempotencyKey = substr(preg_replace('/[^a-zA-Z0-9_-]/', '', $idempotencyKey), 0, 64);
    }

    if (empty($customerName) || strlen($customerName) < 2) {
        jsonError('Please enter your full name.', 400);
    }
    if (empty($customerPhone) || !isValidBangladeshPhone($customerPhone)) {
        jsonError('Please enter a valid Bangladeshi phone / WhatsApp number (e.g. 01700000000).', 400);
    }
    if (!empty($whatsappNumber) && !isValidBangladeshPhone($whatsappNumber)) {
        jsonError('Please enter a valid Bangladeshi WhatsApp number (e.g. 01700000000).', 400);
    }
    if (empty($shippingAddress) || strlen($shippingAddress) < 5) {
        jsonError('Please enter your complete delivery address.', 400);
    }
    if (empty($itemsInput) || !is_array($itemsInput)) {
        jsonError('Cart is empty', 400);
    }

    // Idempotency protection: return previously created order if same request retries
    if (!empty($idempotencyKey)) {
        $dupStmt = $db->prepare("SELECT * FROM orders WHERE idempotency_key = ? LIMIT 1");
        $dupStmt->execute([$idempotencyKey]);
        $existingOrder = $dupStmt->fetch();
        if ($existingOrder) {
            $existingItemsStmt = $db->prepare("SELECT product_id, product_name, brand_name, selected_size, selected_color, chosen_size, quantity, unit_price, line_total FROM order_items WHERE order_id = ?");
            $existingItemsStmt->execute([$existingOrder['id']]);
            $existingItems = $existingItemsStmt->fetchAll();

            $rawExistingType = $existingOrder['order_type'] ?? 'standard';
            $existingType = in_array($rawExistingType, ['standard', 'booking', 'full_payment'], true) ? $rawExistingType : 'standard';
            $existingTotal = (float)$existingOrder['total_amount'];
            $existingDelivery = (float)$existingOrder['delivery_fee'];
            if ($existingType === 'full_payment') {
                $existingAdvPct = isset($existingOrder['advance_percentage']) && (float)$existingOrder['advance_percentage'] > 0 ? (float)$existingOrder['advance_percentage'] : 100.0;
                $existingAdvance = isset($existingOrder['advance_amount']) && $existingOrder['advance_amount'] !== null
                    ? max(0.00, (float)$existingOrder['advance_amount'])
                    : $existingTotal;
            } elseif ($existingType === 'booking') {
                $existingAdvPct = isset($existingOrder['advance_percentage']) && (float)$existingOrder['advance_percentage'] > 0 ? (float)$existingOrder['advance_percentage'] : 30.0;
                $existingAdvance = isset($existingOrder['advance_amount']) && $existingOrder['advance_amount'] !== null
                    ? max(0.00, (float)$existingOrder['advance_amount'])
                    : round($existingTotal * 0.30, 2);
            } else {
                $existingAdvPct = 0.0;
                $existingAdvance = isset($existingOrder['advance_amount']) && $existingOrder['advance_amount'] !== null
                    ? max(0.00, (float)$existingOrder['advance_amount'])
                    : max(0.00, $existingDelivery);
            }
            $existingRemaining = isset($existingOrder['remaining_cod_amount']) && $existingOrder['remaining_cod_amount'] !== null
                ? max(0.00, (float)$existingOrder['remaining_cod_amount'])
                : max(0.00, $existingTotal - $existingAdvance);

            jsonResponse([
                'order_number' => $existingOrder['order_number'],
                'order_type' => $existingType,
                'advance_percentage' => $existingAdvPct,
                'customer_name' => $existingOrder['customer_name'],
                'customer_phone' => $existingOrder['customer_phone'],
                'whatsapp_number' => $existingOrder['whatsapp_number'] ?? '',
                'customer_email' => $existingOrder['customer_email'] ?? '',
                'shipping_address' => $existingOrder['shipping_address'],
                'city_zone' => $existingOrder['city_zone'],
                'subtotal' => (float)$existingOrder['subtotal'],
                'discount' => (float)$existingOrder['discount'],
                'delivery_fee' => $existingDelivery,
                'total_amount' => $existingTotal,
                'advance_amount' => $existingAdvance,
                'remaining_cod_amount' => $existingRemaining,
                'payment_method' => $existingOrder['payment_method'],
                'sender_number' => $existingOrder['sender_number'] ?? '',
                'transaction_ref' => $existingOrder['transaction_ref'] ?? '',
                'payment_note' => $existingOrder['payment_note'] ?? '',
                'payment_verification_status' => $existingOrder['payment_verification_status'] ?: 'pending_verification',
                'payment_rejection_reason' => $existingOrder['payment_rejection_reason'] ?? null,
                'status' => $existingOrder['order_status'] ?? 'pending',
                'items' => $existingItems
            ], 200, 'Order already submitted');
        }
    }

    // Fetch store settings for location-based shipping & advance rules
    $setStmt = $db->query("SELECT setting_key, setting_value FROM store_settings");
    $settings = $setStmt->fetchAll(PDO::FETCH_KEY_PAIR) ?: [];

    $feeDhaka = parseShippingSetting($settings, 'shipping_fee_dhaka', 70.0);
    $feeOutside = parseShippingSetting($settings, 'shipping_fee_outside_dhaka', 130.0);
    $freeThreshold = parseShippingSetting($settings, 'free_shipping_threshold', 3000.0, true);

    // SERVER-SIDE PRICE & ITEM VALIDATION
    $subtotal = 0.00;
    $validatedItems = [];
    $hasBookableProd = false;

    foreach ($itemsInput as $item) {
        $productId = sanitizeString($item['product_id'] ?? $item['productId'] ?? null);
        $size = sanitizeString($item['selected_size'] ?? $item['selectedSize'] ?? null);
        $selectedColor = sanitizeString($item['selected_color'] ?? $item['selectedColor'] ?? '');
        $chosenSize = sanitizeString($item['chosen_size'] ?? $item['chosenSize'] ?? '');
        $qty = (int)($item['quantity'] ?? 1);

        if (!$productId || !$size || $qty <= 0) {
            jsonError('Invalid item payload in order', 400);
        }

        // Get product
        $pStmt = $db->prepare("SELECT id, name, brand, starting_price, inventory_qty, is_bookable, color_options_json, size_options_json FROM products WHERE id = ? AND status = 'published' LIMIT 1");
        $pStmt->execute([$productId]);
        $prod = $pStmt->fetch();
        if (!$prod) {
            jsonError("Product $productId not found or unavailable", 400);
        }

        if ($selectedColor !== '') {
            $allowedColors = json_decode($prod['color_options_json'] ?? '[]', true) ?: [];
            foreach ($allowedColors as $cOpt) {
                $cName = is_array($cOpt) ? ($cOpt['name'] ?? '') : (string)$cOpt;
                if ($cName !== '' && strcasecmp(decodeHtmlString($cName, true), decodeHtmlString($selectedColor, true)) === 0) {
                    $selectedColor = $cName;
                    break;
                }
            }
        }
        if ($chosenSize !== '') {
            $allowedSizes = json_decode($prod['size_options_json'] ?? '[]', true) ?: [];
            foreach ($allowedSizes as $sOpt) {
                $sName = is_string($sOpt) ? $sOpt : (string)($sOpt['name'] ?? $sOpt['size'] ?? '');
                if ($sName !== '' && strcasecmp(decodeHtmlString($sName, true), decodeHtmlString($chosenSize, true)) === 0) {
                    $chosenSize = $sName;
                    break;
                }
            }
        }

        if (!empty($prod['is_bookable'])) {
            $hasBookableProd = true;
        }

        // Get variant price from DB (or base product price only if product has zero variants configured)
        $vStmt = $db->prepare("SELECT id, size, price, stock_qty FROM product_variants WHERE product_id = ? AND size = ? LIMIT 1");
        $vStmt->execute([$productId, $size]);
        $variant = $vStmt->fetch();
        if (!$variant) {
            $allVarStmt = $db->prepare("SELECT id, size, price, stock_qty FROM product_variants WHERE product_id = ?");
            $allVarStmt->execute([$productId]);
            foreach ($allVarStmt->fetchAll() as $candidateVar) {
                if (strcasecmp(decodeHtmlString($candidateVar['size'], true), decodeHtmlString($size, true)) === 0) {
                    $variant = $candidateVar;
                    break;
                }
            }
        }

        if (!$variant) {
            $cntStmt = $db->prepare("SELECT COUNT(*) FROM product_variants WHERE product_id = ?");
            $cntStmt->execute([$productId]);
            $variantCount = (int)$cntStmt->fetchColumn();
            if ($variantCount > 0) {
                jsonError("Variant $size for product {$prod['name']} not found", 400);
            }
            $unitPrice = (float)$prod['starting_price'];
            $availableStock = (int)$prod['inventory_qty'];
            $variantId = null;
        } else {
            $unitPrice = (float)$variant['price'];
            $availableStock = (int)$variant['stock_qty'];
            $variantId = $variant['id'];
        }

        if ($availableStock > 0 && $qty > $availableStock) {
            jsonError("Requested quantity ($qty) exceeds available stock ($availableStock) for {$prod['name']} ({$size})", 400);
        }

        $lineTotal = $unitPrice * $qty;
        $subtotal += $lineTotal;

        $validatedItems[] = [
            'product_id' => $prod['id'],
            'variant_id' => $variantId,
            'product_name' => $prod['name'],
            'brand_name' => $prod['brand'],
            'selected_size' => $size,
            'selected_color' => $selectedColor ?: null,
            'chosen_size' => $chosenSize ?: null,
            'quantity' => $qty,
            'unit_price' => $unitPrice,
            'line_total' => $lineTotal
        ];
    }

    if ($orderType === 'booking' && !$hasBookableProd) {
        jsonError('30% advance payment is only available when your order includes a Pre-Order product.', 400);
    }
    if ($orderType === 'standard' && $hasBookableProd) {
        jsonError('Cash on Delivery is not available for Pre-Order products. Please select 30% Advance or 100% Full Payment at checkout.', 400);
    }

    // Calculate location-based delivery fee
    $isOutsideZone = in_array(strtolower($cityZone), ['outside_dhaka', 'outside_chittagong'], true);
    $deliveryFee = $isOutsideZone ? $feeOutside : $feeDhaka;
    if ($freeThreshold > 0 && $subtotal >= $freeThreshold) {
        $deliveryFee = 0.00;
    }

    // Calculate coupon discount
    $discount = 0.00;
    if ($couponCode) {
        $cStmt = $db->prepare("SELECT * FROM coupons WHERE code = ? AND is_active = 1 LIMIT 1");
        $cStmt->execute([strtoupper(trim($couponCode))]);
        $coupon = $cStmt->fetch();

        $isNotExpired = !$coupon || empty($coupon['expiry_date']) || strtotime($coupon['expiry_date']) >= time();
        if ($coupon && $isNotExpired && $subtotal >= (float)$coupon['min_spend']) {
            if ($coupon['discount_type'] === 'percent') {
                $discount = round(($subtotal * (float)$coupon['discount_value']) / 100, 2);
            } else {
                $discount = min($subtotal, (float)$coupon['discount_value']);
            }
        }
    }

    // Server-authoritative totals
    $totalAmount = round(max(0, ($subtotal - $discount)) + $deliveryFee, 2);

    if ($orderType === 'full_payment') {
        if ($totalAmount <= 0) {
            jsonError('Order total must be greater than zero.', 400);
        }
        $advancePercentage = 100.00;
        $advanceAmount = $totalAmount;
        $remainingCodAmount = 0.00;

        if (isset($input['advance_percentage']) && abs((float)$input['advance_percentage'] - 100.0) > 0.01) {
            jsonError('Invalid full payment advance percentage.', 400);
        }
        if (isset($input['advance_amount']) && abs((float)$input['advance_amount'] - $advanceAmount) > 0.05) {
            jsonError('Full payment amount mismatch detected. Please refresh and try again.', 400);
        }
        if (isset($input['total_amount']) && abs((float)$input['total_amount'] - $totalAmount) > 0.05) {
            jsonError('Order total mismatch detected. Please refresh and try again.', 400);
        }
    } elseif ($orderType === 'booking') {
        if ($totalAmount <= 0) {
            jsonError('Booking total must be greater than zero.', 400);
        }
        $advancePercentage = 30.00;
        $advanceAmount = round($totalAmount * 0.30, 2);
        $remainingCodAmount = round(max(0.00, $totalAmount - $advanceAmount), 2);

        if (isset($input['advance_percentage']) && abs((float)$input['advance_percentage'] - 30.0) > 0.01) {
            jsonError('Invalid booking advance percentage.', 400);
        }
        if (isset($input['advance_amount']) && abs((float)$input['advance_amount'] - $advanceAmount) > 0.05) {
            jsonError('Booking advance amount mismatch detected. Please refresh and try again.', 400);
        }
        if (isset($input['total_amount']) && abs((float)$input['total_amount'] - $totalAmount) > 0.05) {
            jsonError('Booking total mismatch detected. Please refresh and try again.', 400);
        }
    } else {
        // Standard COD with location-based delivery advance deduction
        $advancePercentage = 0.00;
        $advanceAmount = round(min($totalAmount, max(0.00, $deliveryFee)), 2);
        $remainingCodAmount = round(max(0.00, $totalAmount - $advanceAmount), 2);
    }

    $paymentStatus = 'unpaid';

    if ($advanceAmount > 0) {
        if (!in_array($paymentMethod, ['bkash', 'nagad', 'bank_transfer'], true)) {
            jsonError('Please select a valid advance payment method (bKash, Nagad, or Bank Transfer).', 400);
        }

        if ($paymentMethod === 'bkash' || $paymentMethod === 'nagad') {
            if (empty($senderNumber) || !isValidBangladeshPhone($senderNumber)) {
                jsonError('Please enter a valid 11-digit Bangladeshi sender mobile number for your ' . ($paymentMethod === 'bkash' ? 'bKash' : 'Nagad') . ' transfer.', 400);
            }
            if (empty($transactionRef) || strlen(trim($transactionRef)) < 3) {
                jsonError('Please enter the Transaction ID from your ' . ($paymentMethod === 'bkash' ? 'bKash' : 'Nagad') . ' payment.', 400);
            }
        } else {
            if (empty($transactionRef) || strlen(trim($transactionRef)) < 3) {
                jsonError('Please enter your Bank Transfer Reference or Transaction ID.', 400);
            }
        }

        // Prevent duplicate active orders using the exact same transaction reference
        $txCheckStmt = $db->prepare("
            SELECT id, order_number
            FROM orders
            WHERE payment_method = ?
              AND LOWER(TRIM(transaction_ref)) = LOWER(TRIM(?))
              AND COALESCE(payment_verification_status, 'pending_verification') != 'rejected'
              AND order_status != 'cancelled'
            LIMIT 1
        ");
        $txCheckStmt->execute([$paymentMethod, $transactionRef]);
        if ($txCheckStmt->fetch()) {
            jsonError('This Transaction ID / Reference has already been submitted for an active order. Please check your transaction details.', 409);
        }

        $paymentVerificationStatus = 'pending_verification';
    } else {
        $paymentMethod = 'cod';
        $senderNumber = '';
        $transactionRef = '';
        $paymentVerificationStatus = 'verified';
    }

    // DATABASE TRANSACTION
    try {
        $db->beginTransaction();

        // 1. Find or create customer
        $custStmt = $db->prepare("SELECT id FROM customers WHERE phone = ? LIMIT 1");
        $custStmt->execute([$customerPhone]);
        $cust = $custStmt->fetch();

        if ($cust) {
            $customerId = $cust['id'];
            $upCust = $db->prepare("UPDATE customers SET name = ?, email = ?, address = ?, city_zone = ? WHERE id = ?");
            $upCust->execute([$customerName, $customerEmail, $shippingAddress, $cityZone, $customerId]);
        } else {
            $inCust = $db->prepare("INSERT INTO customers (name, email, phone, address, city_zone) VALUES (?, ?, ?, ?, ?)");
            $inCust->execute([$customerName, $customerEmail, $customerPhone, $shippingAddress, $cityZone]);
            $customerId = $db->lastInsertId();
        }

        // 2. Generate Unique Order Number
        $year = date('Y');
        $randomSuffix = strtoupper(bin2hex(random_bytes(3)));
        $orderNumber = "ORD-$year-$randomSuffix";

        // 3. Insert Order (strictly awaiting manual admin payment verification when advance > 0)
        $ordStmt = $db->prepare("
            INSERT INTO orders (
                order_number,
                order_type,
                advance_percentage,
                customer_id,
                customer_name,
                customer_phone,
                whatsapp_number,
                customer_email,
                shipping_address,
                city_zone,
                subtotal,
                discount,
                delivery_fee,
                total_amount,
                advance_amount,
                remaining_cod_amount,
                payment_method,
                sender_number,
                payment_status,
                transaction_ref,
                payment_note,
                payment_verification_status,
                idempotency_key,
                order_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
        ");
        $ordStmt->execute([
            $orderNumber,
            $orderType,
            $advancePercentage,
            $customerId,
            $customerName,
            $customerPhone,
            $whatsappNumber,
            $customerEmail,
            $shippingAddress,
            $cityZone,
            $subtotal,
            $discount,
            $deliveryFee,
            $totalAmount,
            $advanceAmount,
            $remainingCodAmount,
            $paymentMethod,
            $senderNumber ?: null,
            $paymentStatus,
            $transactionRef ?: null,
            $paymentNote ?: null,
            $paymentVerificationStatus,
            $idempotencyKey ?: null
        ]);
        $orderId = $db->lastInsertId();

        // 4. Insert Order Items & Deduct Stock
        $itemIns = $db->prepare("INSERT INTO order_items (order_id, product_id, product_name, brand_name, selected_size, selected_color, chosen_size, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stockDeductVar = $db->prepare("UPDATE product_variants SET stock_qty = CASE WHEN stock_qty >= ? THEN stock_qty - ? ELSE 0 END WHERE id = ?");
        $stockDeductProd = $db->prepare("UPDATE products SET inventory_qty = CASE WHEN inventory_qty >= ? THEN inventory_qty - ? ELSE 0 END WHERE id = ?");
        $logIns = $db->prepare("INSERT INTO inventory_logs (product_id, variant_id, change_qty, previous_qty, new_qty, reason, created_by) VALUES (?, ?, ?, 0, 0, 'order_placed', 'customer')");

        foreach ($validatedItems as $vItem) {
            $itemIns->execute([
                $orderId,
                $vItem['product_id'],
                $vItem['product_name'],
                $vItem['brand_name'],
                $vItem['selected_size'],
                $vItem['selected_color'],
                $vItem['chosen_size'],
                $vItem['quantity'],
                $vItem['unit_price'],
                $vItem['line_total']
            ]);

            if (!empty($vItem['variant_id'])) {
                $stockDeductVar->execute([$vItem['quantity'], $vItem['quantity'], $vItem['variant_id']]);
            }
            $stockDeductProd->execute([$vItem['quantity'], $vItem['quantity'], $vItem['product_id']]);
            $logIns->execute([$vItem['product_id'], $vItem['variant_id'], -$vItem['quantity']]);
        }

        // 5. Status History
        $advFormatted = number_format($advanceAmount, 0);
        if ($orderType === 'full_payment') {
            $histNote = "Order submitted with 100% full {$paymentMethod} payment (৳{$advFormatted}, Ref: {$transactionRef}) — Pending Verification";
        } elseif ($orderType === 'booking') {
            $histNote = "Pre-order booking submitted with 30% {$paymentMethod} advance (৳{$advFormatted}, Ref: {$transactionRef}) — Pending Verification";
        } else {
            $histNote = $advanceAmount > 0
                ? "Order submitted with ৳{$advFormatted} {$paymentMethod} delivery advance (Ref: {$transactionRef}) — Pending Verification"
                : "Order submitted with Cash on Delivery (৳0 advance required)";
        }
        $histStmt = $db->prepare("INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?, NULL, 'pending', ?, 'customer')");
        $histStmt->execute([$orderId, $histNote]);

        $db->commit();

        jsonResponse([
            'order_number' => $orderNumber,
            'order_type' => $orderType,
            'advance_percentage' => $advancePercentage,
            'customer_name' => $customerName,
            'customer_phone' => $customerPhone,
            'whatsapp_number' => $whatsappNumber,
            'customer_email' => $customerEmail,
            'shipping_address' => $shippingAddress,
            'city_zone' => $cityZone,
            'subtotal' => $subtotal,
            'discount' => $discount,
            'delivery_fee' => $deliveryFee,
            'total_amount' => $totalAmount,
            'advance_amount' => $advanceAmount,
            'remaining_cod_amount' => $remainingCodAmount,
            'payment_method' => $paymentMethod,
            'sender_number' => $senderNumber,
            'transaction_ref' => $transactionRef,
            'payment_note' => $paymentNote,
            'payment_verification_status' => $paymentVerificationStatus,
            'payment_rejection_reason' => null,
            'status' => 'pending',
            'items' => $validatedItems
        ], 201, $orderType === 'full_payment'
            ? 'Order submitted and awaiting 100% payment verification'
            : ($orderType === 'booking'
                ? 'Booking submitted and awaiting 30% advance payment verification'
                : ($advanceAmount > 0 ? 'Order submitted and awaiting advance payment verification' : 'Order submitted successfully')));

    } catch (\Exception $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        jsonError('Failed to process order submission. Please try again.', 500);
    }

} else {
    jsonError('Method not allowed', 405);
}
