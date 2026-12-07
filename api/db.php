<?php
/**
 * Database Connection Manager (PDO Singleton)
 */

class Database {
    private static ?PDO $instance = null;

    public static function getConnection(): PDO {
        if (self::$instance === null) {
            $config = require __DIR__ . '/config/config.php';
            $dbConfig = $config['db'];

            try {
                if ($dbConfig['driver'] === 'sqlite') {
                    $dbFile = $dbConfig['file'];
                    $dbDir = dirname($dbFile);
                    if (!is_dir($dbDir)) {
                        mkdir($dbDir, 0755, true);
                    }
                    $dsn = "sqlite:" . $dbFile;
                    self::$instance = new PDO($dsn);
                    self::$instance->exec("PRAGMA foreign_keys = ON;");
                } else {
                    $dsn = sprintf(
                        "mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4",
                        $dbConfig['host'],
                        $dbConfig['port'],
                        $dbConfig['name']
                    );
                    self::$instance = new PDO($dsn, $dbConfig['user'], $dbConfig['pass']);
                    self::$instance->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
                }

                self::$instance->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
                self::$instance->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);

                // Auto-migrate missing columns if needed
                $columnsToEnsure = ['top_notes', 'heart_notes', 'base_notes', 'attributes_json', 'scent_profile_json'];
                foreach ($columnsToEnsure as $col) {
                    try {
                        self::$instance->exec("ALTER TABLE products ADD COLUMN {$col} TEXT NULL");
                    } catch (\Exception $e) {
                        // Column already exists or table not yet created
                    }
                }

                try {
                    self::$instance->exec("ALTER TABLE products ADD COLUMN is_bookable TINYINT(1) NOT NULL DEFAULT 0");
                } catch (\Exception $e) {
                    // Column already exists
                }

                $productOptionColumns = [
                    "color_options_json TEXT NULL",
                    "size_options_json TEXT NULL",
                    "size_chart_image VARCHAR(255) NULL",
                ];
                foreach ($productOptionColumns as $colDef) {
                    try {
                        self::$instance->exec("ALTER TABLE products ADD COLUMN {$colDef}");
                    } catch (\Exception $e) {
                        // Column already exists
                    }
                }

                $orderItemOptionColumns = [
                    "selected_color VARCHAR(100) NULL",
                    "chosen_size VARCHAR(100) NULL",
                ];
                foreach ($orderItemOptionColumns as $colDef) {
                    try {
                        self::$instance->exec("ALTER TABLE order_items ADD COLUMN {$colDef}");
                    } catch (\Exception $e) {
                        // Column already exists
                    }
                }

                try {
                    self::$instance->exec("ALTER TABLE product_variants ADD COLUMN image VARCHAR(255) NULL");
                } catch (\Exception $e) {
                    // Column already exists
                }

                try {
                    self::$instance->exec("ALTER TABLE reviews ADD COLUMN photos_json TEXT NULL");
                } catch (\Exception $e) {
                    // Column already exists
                }

                try {
                    self::$instance->exec("ALTER TABLE orders ADD COLUMN whatsapp_number VARCHAR(50) NULL");
                } catch (\Exception $e) {
                    // Column already exists
                }

                $orderPaymentColumns = [
                    "order_type VARCHAR(32) NOT NULL DEFAULT 'standard'",
                    "advance_percentage DECIMAL(5,2) NOT NULL DEFAULT 0.00",
                    "advance_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00",
                    "remaining_cod_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00",
                    "sender_number VARCHAR(50) NULL",
                    "payment_note TEXT NULL",
                    "payment_verification_status VARCHAR(50) NOT NULL DEFAULT 'pending_verification'",
                    "payment_verified_at DATETIME NULL",
                    "payment_verified_by VARCHAR(100) NULL",
                    "payment_rejection_reason TEXT NULL",
                    "idempotency_key VARCHAR(64) NULL",
                ];
                foreach ($orderPaymentColumns as $colDef) {
                    try {
                        self::$instance->exec("ALTER TABLE orders ADD COLUMN {$colDef}");
                    } catch (\Exception $e) {
                        // Column already exists
                    }
                }

                // Auto-create collections tables if missing
                try {
                    self::$instance->exec("CREATE TABLE IF NOT EXISTS collections (
                        id VARCHAR(64) PRIMARY KEY,
                        title VARCHAR(255) NOT NULL,
                        slug VARCHAR(191) NOT NULL UNIQUE,
                        description TEXT NULL,
                        image VARCHAR(255) NULL,
                        rule_type VARCHAR(50) DEFAULT 'manual',
                        rule_value VARCHAR(100) NULL,
                        display_order INT DEFAULT 0,
                        is_enabled TINYINT(1) DEFAULT 1,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )");
                    self::$instance->exec("CREATE TABLE IF NOT EXISTS collection_products (
                        collection_id VARCHAR(64) NOT NULL,
                        product_id VARCHAR(64) NOT NULL,
                        PRIMARY KEY (collection_id, product_id)
                    )");
                } catch (\Exception $e) {
                    // Ignore migration errors
                }

                // Auto-create ML Perfume Inventory tables if missing
                try {
                    self::$instance->exec("CREATE TABLE IF NOT EXISTS perfume_inventory (
                        id VARCHAR(64) PRIMARY KEY,
                        product_id VARCHAR(64) NULL,
                        brand VARCHAR(100) NOT NULL,
                        name VARCHAR(255) NOT NULL,
                        bottle_size_ml DECIMAL(10,2) NOT NULL DEFAULT 100.00,
                        remaining_ml DECIMAL(10,2) NOT NULL DEFAULT 100.00,
                        low_stock_threshold_ml DECIMAL(10,2) NOT NULL DEFAULT 15.00,
                        notes TEXT NULL,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )");

                    $isSqlite = ($dbConfig['driver'] === 'sqlite');
                    $autoInc = $isSqlite ? "INTEGER PRIMARY KEY AUTOINCREMENT" : "INT AUTO_INCREMENT PRIMARY KEY";
                    self::$instance->exec("CREATE TABLE IF NOT EXISTS inventory_transactions (
                        id {$autoInc},
                        inventory_id VARCHAR(64) NOT NULL,
                        order_id INT NULL,
                        transaction_type VARCHAR(50) NOT NULL,
                        change_ml DECIMAL(10,2) NOT NULL,
                        previous_ml DECIMAL(10,2) NOT NULL,
                        new_ml DECIMAL(10,2) NOT NULL,
                        notes TEXT NULL,
                        created_by VARCHAR(100) DEFAULT 'system',
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )");

                    // Initial seed if inventory is empty
                    $chk = self::$instance->query("SELECT COUNT(*) FROM perfume_inventory")->fetchColumn();
                    if ($chk == 0) {
                        $prods = self::$instance->query("SELECT id, brand, name FROM products")->fetchAll();
                        $insInv = self::$instance->prepare("INSERT INTO perfume_inventory (id, product_id, brand, name, bottle_size_ml, remaining_ml, low_stock_threshold_ml, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
                        $insTx = self::$instance->prepare("INSERT INTO inventory_transactions (inventory_id, transaction_type, change_ml, previous_ml, new_ml, notes, created_by) VALUES (?, 'initial_stock', ?, 0, ?, 'Initial system seed stock', 'system')");

                        foreach ($prods as $p) {
                            $invId = 'inv-' . substr(md5($p['id']), 0, 10);
                            $bottleSize = 100.00;
                            $remMl = 100.00;
                            $insInv->execute([$invId, $p['id'], $p['brand'], $p['name'], $bottleSize, $remMl, 15.00, 'Original master perfume bottle']);
                            $insTx->execute([$invId, $remMl, $remMl]);
                        }
                    }
                } catch (\Exception $e) {
                    // Ignore migration errors
                }

                // Auto-create Steadfast Courier Shipments table if missing
                try {
                    $isSqlite = ($dbConfig['driver'] === 'sqlite');
                    $autoInc = $isSqlite ? "INTEGER PRIMARY KEY AUTOINCREMENT" : "INT AUTO_INCREMENT PRIMARY KEY";
                    self::$instance->exec("CREATE TABLE IF NOT EXISTS steadfast_shipments (
                        id {$autoInc},
                        order_id INT NOT NULL,
                        order_number VARCHAR(50) NOT NULL,
                        invoice VARCHAR(100) NOT NULL UNIQUE,
                        consignment_id VARCHAR(100) NULL,
                        tracking_code VARCHAR(100) NULL,
                        courier_status VARCHAR(64) NOT NULL DEFAULT 'pending',
                        submission_status VARCHAR(32) NOT NULL DEFAULT 'pending',
                        recipient_name VARCHAR(150) NOT NULL,
                        recipient_phone VARCHAR(50) NOT NULL,
                        recipient_address TEXT NOT NULL,
                        cod_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                        note TEXT NULL,
                        attempt_count INT NOT NULL DEFAULT 1,
                        api_response TEXT NULL,
                        error_message TEXT NULL,
                        submitted_by VARCHAR(100) NULL,
                        submitted_at DATETIME NULL,
                        last_tracked_at DATETIME NULL,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )");
                    self::$instance->exec("CREATE INDEX IF NOT EXISTS idx_sf_order_id ON steadfast_shipments(order_id)");
                    self::$instance->exec("CREATE INDEX IF NOT EXISTS idx_sf_consignment_id ON steadfast_shipments(consignment_id)");
                    self::$instance->exec("CREATE INDEX IF NOT EXISTS idx_sf_tracking_code ON steadfast_shipments(tracking_code)");
                    self::$instance->exec("CREATE INDEX IF NOT EXISTS idx_sf_sub_status ON steadfast_shipments(submission_status)");
                } catch (\Exception $e) {
                    // Ignore migration errors
                }

            } catch (PDOException $e) {
                // Return safe error message without leaking DB credentials
                $msg = ($config['env'] === 'development') ? "Database connection error: " . $e->getMessage() : "Database connection failure";
                jsonError($msg, 500);
            }
        }
        return self::$instance;
    }
}
