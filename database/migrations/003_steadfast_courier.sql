-- Migration 003: Steadfast Courier Integration
-- Compatible with MariaDB / MySQL 5.7+ / 8.0+ and SQLite 3

CREATE TABLE IF NOT EXISTS `steadfast_shipments` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT NOT NULL,
  `order_number` VARCHAR(50) NOT NULL,
  `invoice` VARCHAR(100) NOT NULL UNIQUE,
  `consignment_id` VARCHAR(100) NULL,
  `tracking_code` VARCHAR(100) NULL,
  `courier_status` VARCHAR(64) NOT NULL DEFAULT 'pending',
  `submission_status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `recipient_name` VARCHAR(150) NOT NULL,
  `recipient_phone` VARCHAR(50) NOT NULL,
  `recipient_address` TEXT NOT NULL,
  `cod_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `note` TEXT NULL,
  `attempt_count` INT NOT NULL DEFAULT 1,
  `api_response` LONGTEXT NULL,
  `error_message` TEXT NULL,
  `submitted_by` VARCHAR(100) NULL,
  `submitted_at` DATETIME NULL,
  `last_tracked_at` DATETIME NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IF NOT EXISTS `idx_sf_order_id` ON `steadfast_shipments`(`order_id`);
CREATE INDEX IF NOT EXISTS `idx_sf_consignment_id` ON `steadfast_shipments`(`consignment_id`);
CREATE INDEX IF NOT EXISTS `idx_sf_tracking_code` ON `steadfast_shipments`(`tracking_code`);
CREATE INDEX IF NOT EXISTS `idx_sf_sub_status` ON `steadfast_shipments`(`submission_status`);
