<?php
/**
 * Admin Product CRUD REST Endpoint
 */

require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../db.php';

sendCorsAndHeaders();
$admin = requireAdminAuth();

$db = Database::getConnection();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $id = $_GET['id'] ?? null;
    if ($id) {
        $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
        $stmt->execute([$id]);
        $product = $stmt->fetch();

        if (!$product) {
            jsonError('Product not found', 404);
        }

        $vStmt = $db->prepare("SELECT * FROM product_variants WHERE product_id = ? ORDER BY price ASC");
        $vStmt->execute([$id]);
        $variants = $vStmt->fetchAll();

        $imgStmt = $db->prepare("SELECT * FROM product_images WHERE product_id = ? ORDER BY display_order ASC");
        $imgStmt->execute([$id]);
        $images = $imgStmt->fetchAll();

        $product['variants'] = $variants;
        $product['images'] = array_map(function($i) { return $i['image_path']; }, $images);
        $product['additional_images'] = array_map(function($i) { return $i['image_path']; }, $images);
        $product['gallery_images'] = $images;
        $product['notes'] = json_decode($product['notes'] ?? '[]', true) ?: [];
        $product['top_notes'] = json_decode($product['top_notes'] ?? '[]', true) ?: [];
        $product['heart_notes'] = json_decode($product['heart_notes'] ?? '[]', true) ?: [];
        $product['base_notes'] = json_decode($product['base_notes'] ?? '[]', true) ?: [];
        $product['attributes'] = json_decode($product['attributes_json'] ?? '[]', true) ?: [];
        $product['scent_profile'] = json_decode($product['scent_profile_json'] ?? '{}', true) ?: new \stdClass();
        $product['scentProfile'] = $product['scent_profile'];
        $product['is_bookable'] = !empty($product['is_bookable']);
        $product['isBookable'] = $product['is_bookable'];

        jsonResponse($product, 200);
    } else {
        $stmt = $db->query("SELECT * FROM products ORDER BY created_at DESC");
        $products = $stmt->fetchAll();

        foreach ($products as &$p) {
            $vStmt = $db->prepare("SELECT * FROM product_variants WHERE product_id = ? ORDER BY price ASC");
            $vStmt->execute([$p['id']]);
            $p['variants'] = $vStmt->fetchAll();

            $imgStmt = $db->prepare("SELECT image_path FROM product_images WHERE product_id = ? ORDER BY display_order ASC");
            $imgStmt->execute([$p['id']]);
            $imgRows = $imgStmt->fetchAll();
            $p['additional_images'] = array_column($imgRows, 'image_path');
            $p['images'] = array_column($imgRows, 'image_path');

            $p['notes'] = json_decode($p['notes'] ?? '[]', true) ?: [];
            $p['top_notes'] = json_decode($p['top_notes'] ?? '[]', true) ?: [];
            $p['heart_notes'] = json_decode($p['heart_notes'] ?? '[]', true) ?: [];
            $p['base_notes'] = json_decode($p['base_notes'] ?? '[]', true) ?: [];
            $p['attributes'] = json_decode($p['attributes_json'] ?? '[]', true) ?: [];
            $p['scent_profile'] = json_decode($p['scent_profile_json'] ?? '{}', true) ?: new \stdClass();
            $p['scentProfile'] = $p['scent_profile'];
            $p['is_bookable'] = !empty($p['is_bookable']);
            $p['isBookable'] = $p['is_bookable'];
        }

        jsonResponse($products, 200);
    }

} elseif ($method === 'POST') {
    verifyCsrfToken();
    // Create product
    $input = getJsonInput();

    $id = sanitizeString($input['id'] ?? ('prod-' . bin2hex(random_bytes(4))));
    $brand = sanitizeString($input['brand'] ?? 'ARRINA');
    $name = sanitizeString($input['name'] ?? '');
    $slug = sanitizeString($input['slug'] ?? slugify($name));
    $category = sanitizeString($input['category'] ?? 'Unisex');
    $gender = sanitizeString($input['gender'] ?? 'Unisex');
    $concentration = sanitizeString($input['concentration'] ?? 'Eau de Parfum');
    $startingPrice = (float)($input['starting_price'] ?? $input['startingPrice'] ?? 0.00);
    $costPrice = (float)($input['cost_price'] ?? 0.00);
    $shortDescription = sanitizeString($input['short_description'] ?? $input['shortDescription'] ?? '');
    $description = sanitizeString($input['description'] ?? '');
    $image = sanitizeString($input['image'] ?? '/src/assets/images/element_pure_portions_bottle_1791911761812.jpg');
    $notes = is_array($input['notes'] ?? null) ? json_encode(decodeRecursive($input['notes']), JSON_UNESCAPED_UNICODE) : json_encode([]);
    $topNotes = is_array($input['top_notes'] ?? $input['topNotes'] ?? null) ? json_encode(decodeRecursive($input['top_notes'] ?? $input['topNotes']), JSON_UNESCAPED_UNICODE) : json_encode([]);
    $heartNotes = is_array($input['heart_notes'] ?? $input['heartNotes'] ?? null) ? json_encode(decodeRecursive($input['heart_notes'] ?? $input['heartNotes']), JSON_UNESCAPED_UNICODE) : json_encode([]);
    $baseNotes = is_array($input['base_notes'] ?? $input['baseNotes'] ?? null) ? json_encode(decodeRecursive($input['base_notes'] ?? $input['baseNotes']), JSON_UNESCAPED_UNICODE) : json_encode([]);
    $attributesJson = is_array($input['attributes'] ?? $input['attributes_json'] ?? null) ? json_encode(decodeRecursive($input['attributes'] ?? $input['attributes_json']), JSON_UNESCAPED_UNICODE) : json_encode([]);

    $scentProfileData = $input['scent_profile'] ?? $input['scentProfile'] ?? $input['scent_profile_json'] ?? null;
    if (is_string($scentProfileData)) {
        $scentProfileJson = $scentProfileData;
    } elseif (is_array($scentProfileData) || is_object($scentProfileData)) {
        $scentProfileJson = json_encode(decodeRecursive($scentProfileData), JSON_UNESCAPED_UNICODE);
    } else {
        $scentProfileJson = json_encode(new \stdClass());
    }

    $status = sanitizeString($input['status'] ?? 'published');
    $inventoryQty = (int)($input['inventory_qty'] ?? $input['inventoryQty'] ?? 100);
    $isFeatured = !empty($input['is_featured']) ? 1 : 0;
    $isNewArrival = !empty($input['is_new_arrival']) ? 1 : 0;
    $rawIsBookable = array_key_exists('is_bookable', $input)
        ? $input['is_bookable']
        : ($input['isBookable'] ?? false);
    $isBookable = (!empty($rawIsBookable) && $rawIsBookable !== 'false' && $rawIsBookable !== '0') ? 1 : 0;

    if (empty($name)) {
        jsonError('Product name is required', 400);
    }

    try {
        $db->beginTransaction();

        $stmt = $db->prepare("INSERT INTO products (id, brand, name, slug, category, gender, concentration, starting_price, cost_price, short_description, description, image, notes, top_notes, heart_notes, base_notes, attributes_json, scent_profile_json, status, inventory_qty, is_featured, is_new_arrival, is_bookable) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([
            $id, $brand, $name, $slug, $category, $gender, $concentration,
            $startingPrice, $costPrice, $shortDescription, $description,
            $image, $notes, $topNotes, $heartNotes, $baseNotes, $attributesJson, $scentProfileJson, $status, $inventoryQty, $isFeatured, $isNewArrival, $isBookable
        ]);

        // Variants
        $variants = $input['variants'] ?? $input['sizes'] ?? [];
        if (!empty($variants) && is_array($variants)) {
            $vStmt = $db->prepare("INSERT INTO product_variants (id, product_id, size, price, cost_price, sku, stock_qty, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            foreach ($variants as $idx => $v) {
                $vSize = sanitizeString($v['size'] ?? '5ml');
                $vPrice = (float)($v['price'] ?? $startingPrice);
                $vCost = (float)($v['cost_price'] ?? 0.00);
                $vSku = sanitizeString($v['sku'] ?? ($id . '-' . $vSize));
                $vStock = (int)($v['stock_qty'] ?? $inventoryQty);
                $vImg = sanitizeString($v['image'] ?? $v['img_url'] ?? '');
                $varId = $id . '-var-' . ($idx + 1);

                $vStmt->execute([$varId, $id, $vSize, $vPrice, $vCost, $vSku, $vStock, $vImg]);
            }
        }

        // Additional Gallery Images
        $additionalImages = $input['additional_images'] ?? $input['additionalImages'] ?? $input['images'] ?? [];
        if (!empty($additionalImages) && is_array($additionalImages)) {
            $imgStmt = $db->prepare("INSERT INTO product_images (product_id, image_path, display_order, is_primary) VALUES (?, ?, ?, 0)");
            foreach ($additionalImages as $order => $imgPath) {
                if (is_string($imgPath) && !empty(trim($imgPath))) {
                    $imgStmt->execute([$id, trim($imgPath), $order + 1]);
                }
            }
        }

        // Audit Log
        $logStmt = $db->prepare("INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES (?, 'create_product', 'products', ?, ?)");
        $logStmt->execute([$admin['id'], $id, "Created product: $name"]);

        $db->commit();
        jsonResponse(['id' => $id], 201, 'Product created successfully');

    } catch (\Exception $e) {
        if ($db->inTransaction()) $db->rollBack();
        jsonError('Failed to create product: ' . $e->getMessage(), 500);
    }

} elseif ($method === 'PUT') {
    verifyCsrfToken();
    // Update product
    $input = getJsonInput();
    $id = sanitizeString($_GET['id'] ?? $input['id'] ?? null);

    if (!$id) {
        jsonError('Product ID required for update', 400);
    }

    $brand = sanitizeString($input['brand'] ?? 'ARRINA');
    $name = sanitizeString($input['name'] ?? '');
    $slug = sanitizeString($input['slug'] ?? slugify($name));
    $category = sanitizeString($input['category'] ?? 'Unisex');
    $gender = sanitizeString($input['gender'] ?? 'Unisex');
    $concentration = sanitizeString($input['concentration'] ?? 'Eau de Parfum');
    $startingPrice = (float)($input['starting_price'] ?? $input['startingPrice'] ?? 0.00);
    $costPrice = (float)($input['cost_price'] ?? 0.00);
    $shortDescription = sanitizeString($input['short_description'] ?? $input['shortDescription'] ?? '');
    $description = sanitizeString($input['description'] ?? '');
    $image = sanitizeString($input['image'] ?? '');
    $notes = is_array($input['notes'] ?? null) ? json_encode(decodeRecursive($input['notes']), JSON_UNESCAPED_UNICODE) : json_encode([]);
    $topNotes = is_array($input['top_notes'] ?? $input['topNotes'] ?? null) ? json_encode(decodeRecursive($input['top_notes'] ?? $input['topNotes']), JSON_UNESCAPED_UNICODE) : json_encode([]);
    $heartNotes = is_array($input['heart_notes'] ?? $input['heartNotes'] ?? null) ? json_encode(decodeRecursive($input['heart_notes'] ?? $input['heartNotes']), JSON_UNESCAPED_UNICODE) : json_encode([]);
    $baseNotes = is_array($input['base_notes'] ?? $input['baseNotes'] ?? null) ? json_encode(decodeRecursive($input['base_notes'] ?? $input['baseNotes']), JSON_UNESCAPED_UNICODE) : json_encode([]);
    $attributesJson = is_array($input['attributes'] ?? $input['attributes_json'] ?? null) ? json_encode(decodeRecursive($input['attributes'] ?? $input['attributes_json']), JSON_UNESCAPED_UNICODE) : json_encode([]);

    // Check if scent_profile is explicitly passed in input
    $hasScentProfileInInput = array_key_exists('scent_profile', $input) || array_key_exists('scentProfile', $input) || array_key_exists('scent_profile_json', $input);
    $scentProfileData = $input['scent_profile'] ?? $input['scentProfile'] ?? $input['scent_profile_json'] ?? null;
    if (is_string($scentProfileData)) {
        $scentProfileJson = $scentProfileData;
    } elseif (is_array($scentProfileData) || is_object($scentProfileData)) {
        $scentProfileJson = json_encode(decodeRecursive($scentProfileData), JSON_UNESCAPED_UNICODE);
    } else {
        $scentProfileJson = null;
    }

    $status = sanitizeString($input['status'] ?? 'published');
    $inventoryQty = (int)($input['inventory_qty'] ?? $input['inventoryQty'] ?? 100);
    $isFeatured = !empty($input['is_featured']) ? 1 : 0;
    $isNewArrival = !empty($input['is_new_arrival']) ? 1 : 0;
    $rawIsBookable = array_key_exists('is_bookable', $input)
        ? $input['is_bookable']
        : ($input['isBookable'] ?? false);
    $isBookable = (!empty($rawIsBookable) && $rawIsBookable !== 'false' && $rawIsBookable !== '0') ? 1 : 0;

    try {
        $db->beginTransaction();

        $setFields = [
            "brand = ?",
            "name = ?",
            "slug = ?",
            "category = ?",
            "gender = ?",
            "concentration = ?",
            "starting_price = ?",
            "cost_price = ?",
            "short_description = ?",
            "description = ?",
        ];
        $updateParams = [
            $brand,
            $name,
            $slug,
            $category,
            $gender,
            $concentration,
            $startingPrice,
            $costPrice,
            $shortDescription,
            $description,
        ];

        if ($image !== '') {
            $setFields[] = "image = ?";
            $updateParams[] = $image;
        }

        $setFields[] = "notes = ?";
        $updateParams[] = $notes;
        $setFields[] = "top_notes = ?";
        $updateParams[] = $topNotes;
        $setFields[] = "heart_notes = ?";
        $updateParams[] = $heartNotes;
        $setFields[] = "base_notes = ?";
        $updateParams[] = $baseNotes;
        $setFields[] = "attributes_json = ?";
        $updateParams[] = $attributesJson;

        if ($hasScentProfileInInput && $scentProfileJson !== null) {
            $setFields[] = "scent_profile_json = ?";
            $updateParams[] = $scentProfileJson;
        }

        $setFields[] = "status = ?";
        $updateParams[] = $status;
        $setFields[] = "inventory_qty = ?";
        $updateParams[] = $inventoryQty;
        $setFields[] = "is_featured = ?";
        $updateParams[] = $isFeatured;
        $setFields[] = "is_new_arrival = ?";
        $updateParams[] = $isNewArrival;
        $setFields[] = "is_bookable = ?";
        $updateParams[] = $isBookable;

        $updateParams[] = $id;
        $updateSql = "UPDATE products SET " . implode(", ", $setFields) . " WHERE id = ?";
        $uStmt = $db->prepare($updateSql);
        $uStmt->execute($updateParams);

        // Sync Variants
        $hasVariantsInInput = array_key_exists('variants', $input) || array_key_exists('sizes', $input);
        $variants = $input['variants'] ?? $input['sizes'] ?? [];
        if ($hasVariantsInInput && is_array($variants)) {
            $delVarStmt = $db->prepare("DELETE FROM product_variants WHERE product_id = ?");
            $delVarStmt->execute([$id]);
            if (!empty($variants)) {
                $vStmt = $db->prepare("INSERT INTO product_variants (id, product_id, size, price, cost_price, sku, stock_qty, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
                foreach ($variants as $idx => $v) {
                    $vSize = sanitizeString($v['size'] ?? '5ml');
                    $vPrice = (float)($v['price'] ?? $startingPrice);
                    $vCost = (float)($v['cost_price'] ?? 0.00);
                    $vSku = sanitizeString($v['sku'] ?? ($id . '-' . $vSize));
                    $vStock = (int)($v['stock_qty'] ?? $inventoryQty);
                    $vImg = sanitizeString($v['image'] ?? $v['img_url'] ?? '');
                    $varId = $id . '-var-' . ($idx + 1);

                    $vStmt->execute([$varId, $id, $vSize, $vPrice, $vCost, $vSku, $vStock, $vImg]);
                }
            }
        }

        // Sync Gallery Images
        $additionalImages = $input['additional_images'] ?? $input['additionalImages'] ?? $input['images'] ?? null;
        if ($additionalImages !== null && is_array($additionalImages)) {
            $delImgStmt = $db->prepare("DELETE FROM product_images WHERE product_id = ?");
            $delImgStmt->execute([$id]);
            $imgStmt = $db->prepare("INSERT INTO product_images (product_id, image_path, display_order, is_primary) VALUES (?, ?, ?, 0)");
            foreach ($additionalImages as $order => $imgPath) {
                if (is_string($imgPath) && !empty(trim($imgPath))) {
                    $imgStmt->execute([$id, trim($imgPath), $order + 1]);
                }
            }
        }

        // Audit Log
        $logStmt = $db->prepare("INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES (?, 'update_product', 'products', ?, ?)");
        $logStmt->execute([$admin['id'], $id, "Updated product: $name"]);

        $db->commit();
        jsonResponse(null, 200, 'Product updated successfully');

    } catch (\Exception $e) {
        if ($db->inTransaction()) $db->rollBack();
        jsonError('Failed to update product: ' . $e->getMessage(), 500);
    }

} elseif ($method === 'DELETE') {
    verifyCsrfToken();
    $id = sanitizeString($_GET['id'] ?? null);
    if (!$id) {
        jsonError('Product ID required', 400);
    }

    $stmt = $db->prepare("UPDATE products SET status = 'archived' WHERE id = ?");
    $stmt->execute([$id]);

    $logStmt = $db->prepare("INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES (?, 'archive_product', 'products', ?, ?)");
    $logStmt->execute([$admin['id'], $id, "Archived product ID: $id"]);

    jsonResponse(null, 200, 'Product archived');
} else {
    jsonError('Method not allowed', 405);
}
