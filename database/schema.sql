-- Smart Garments Order & Production Tracking System
-- MySQL schema (11 tables). Safe to run more than once.
-- The backend runs this file automatically on startup, so you do not
-- need the Railway database console to create tables.

CREATE TABLE IF NOT EXISTS buyers (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  company_name  VARCHAR(150) NOT NULL,
  contact_name  VARCHAR(120) NULL,
  email         VARCHAR(190) NULL,
  phone         VARCHAR(40)  NULL,
  address       VARCHAR(255) NULL,
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_buyers_company (company_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name      VARCHAR(120) NOT NULL,
  email          VARCHAR(190) NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('MANAGER','STAFF','BUYER') NOT NULL,
  buyer_id       INT UNSIGNED NULL,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  last_login_at  DATETIME     NULL,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_buyer (buyer_id),
  CONSTRAINT fk_users_buyer FOREIGN KEY (buyer_id) REFERENCES buyers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS products (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_code  VARCHAR(40)  NOT NULL,
  name          VARCHAR(150) NOT NULL,
  category      VARCHAR(80)  NULL,
  description   VARCHAR(255) NULL,
  unit_price    DECIMAL(12,2) NULL,
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_products_code (product_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS orders (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_number  VARCHAR(40)  NOT NULL,
  buyer_id      INT UNSIGNED NOT NULL,
  order_date    DATE         NOT NULL,
  due_date      DATE         NOT NULL,
  status        ENUM('PENDING','CONFIRMED','IN_PRODUCTION','COMPLETED','DELIVERED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  notes         TEXT         NULL,
  created_by    INT UNSIGNED NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_orders_number (order_number),
  KEY idx_orders_buyer (buyer_id),
  KEY idx_orders_status (status),
  KEY idx_orders_due (due_date),
  CONSTRAINT fk_orders_buyer FOREIGN KEY (buyer_id) REFERENCES buyers(id),
  CONSTRAINT fk_orders_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_items (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id    INT UNSIGNED NOT NULL,
  product_id  INT UNSIGNED NOT NULL,
  quantity    INT UNSIGNED NOT NULL,
  unit_price  DECIMAL(12,2) NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_items_order (order_id),
  KEY idx_items_product (product_id),
  CONSTRAINT fk_items_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_items_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT chk_items_qty CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Production history. Normal entries are positive. A manager correction
-- is a separate CORRECTION row (may be negative) so history is never erased.
CREATE TABLE IF NOT EXISTS production_records (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_item_id      INT UNSIGNED NOT NULL,
  production_date    DATE         NOT NULL,
  quantity_produced  INT          NOT NULL,
  entry_type         ENUM('PRODUCTION','CORRECTION') NOT NULL DEFAULT 'PRODUCTION',
  notes              VARCHAR(255) NULL,
  recorded_by        INT UNSIGNED NOT NULL,
  created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_prod_item (order_item_id),
  KEY idx_prod_date (production_date),
  CONSTRAINT fk_prod_item FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  CONSTRAINT fk_prod_user FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS materials (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  material_code  VARCHAR(40)  NOT NULL,
  name           VARCHAR(150) NOT NULL,
  unit           VARCHAR(30)  NOT NULL,
  minimum_stock  DECIMAL(12,2) NOT NULL DEFAULT 0,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_materials_code (material_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Current stock is always SUM(IN) - SUM(OUT) from this table.
CREATE TABLE IF NOT EXISTS inventory_transactions (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  material_id       INT UNSIGNED NOT NULL,
  transaction_type  ENUM('IN','OUT') NOT NULL,
  quantity          DECIMAL(12,2) NOT NULL,
  transaction_date  DATE         NOT NULL,
  order_item_id     INT UNSIGNED NULL,
  notes             VARCHAR(255) NULL,
  recorded_by       INT UNSIGNED NOT NULL,
  created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_inv_material (material_id),
  KEY idx_inv_date (transaction_date),
  CONSTRAINT fk_inv_material FOREIGN KEY (material_id) REFERENCES materials(id),
  CONSTRAINT fk_inv_item FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  CONSTRAINT fk_inv_user FOREIGN KEY (recorded_by) REFERENCES users(id),
  CONSTRAINT chk_inv_qty CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Capacity periods. weekly_off_days is a comma list of weekday numbers
-- (0 = Sunday ... 6 = Saturday). Example: '5' means Friday is off.
CREATE TABLE IF NOT EXISTS production_capacity (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  start_date       DATE         NOT NULL,
  end_date         DATE         NOT NULL,
  daily_capacity   INT UNSIGNED NOT NULL,
  weekly_off_days  VARCHAR(20)  NOT NULL DEFAULT '5',
  notes            VARCHAR(255) NULL,
  created_by       INT UNSIGNED NULL,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_cap_dates (start_date, end_date),
  CONSTRAINT fk_cap_user FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT chk_cap_qty CHECK (daily_capacity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Calendar exceptions: HOLIDAY closes a normal day,
-- WORKING opens a day that is normally a weekly off.
CREATE TABLE IF NOT EXISTS factory_calendar (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  calendar_date  DATE         NOT NULL,
  day_type       ENUM('HOLIDAY','WORKING') NOT NULL DEFAULT 'HOLIDAY',
  description    VARCHAR(150) NULL,
  created_by     INT UNSIGNED NULL,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_calendar_date (calendar_date),
  CONSTRAINT fk_cal_user FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_status_history (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id    INT UNSIGNED NOT NULL,
  old_status  VARCHAR(20)  NULL,
  new_status  VARCHAR(20)  NOT NULL,
  note        VARCHAR(255) NULL,
  changed_by  INT UNSIGNED NULL,
  changed_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_hist_order (order_id),
  CONSTRAINT fk_hist_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_hist_user FOREIGN KEY (changed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
