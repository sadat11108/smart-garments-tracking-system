
-- Smart Garments Order & Production Tracking System
-- Database schema
-- MySQL 8.0+

-- Select the Railway-created database before running this script.

-- 1. USERS 01621586331
CREATE TABLE users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(190) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('MANAGER', 'STAFF', 'BUYER') NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. BUYERS
CREATE TABLE buyers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL UNIQUE,
    company_name VARCHAR(180),
    contact_number VARCHAR(30),
    address TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_buyers_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 3. PRODUCTS
CREATE TABLE products (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    product_code VARCHAR(50) NOT NULL UNIQUE,
    product_name VARCHAR(180) NOT NULL,
    description TEXT,
    category VARCHAR(100),
    unit VARCHAR(30) NOT NULL DEFAULT 'pieces',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. ORDERS
CREATE TABLE orders (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_number VARCHAR(50) NOT NULL UNIQUE,
    buyer_id BIGINT UNSIGNED NOT NULL,
    order_date DATE NOT NULL,
    due_date DATE NOT NULL,
    status ENUM(
        'PENDING',
        'CONFIRMED',
        'IN_PRODUCTION',
        'COMPLETED',
        'DELIVERED',
        'CANCELLED'
    ) NOT NULL DEFAULT 'PENDING',
    notes TEXT,
    created_by BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_orders_buyer
        FOREIGN KEY (buyer_id) REFERENCES buyers(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_orders_creator
        FOREIGN KEY (created_by) REFERENCES users(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT chk_order_dates
        CHECK (due_date >= order_date),

    INDEX idx_orders_buyer (buyer_id),
    INDEX idx_orders_status (status),
    INDEX idx_orders_due_date (due_date)
) ENGINE=InnoDB;

-- 5. ORDER ITEMS
-- One order can contain multiple products.
CREATE TABLE order_items (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    unit_price DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_order_items_order
        FOREIGN KEY (order_id) REFERENCES orders(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_order_items_product
        FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT chk_order_item_quantity
        CHECK (quantity > 0),

    CONSTRAINT chk_order_item_price
        CHECK (unit_price >= 0),

    INDEX idx_order_items_order (order_id),
    INDEX idx_order_items_product (product_id)
) ENGINE=InnoDB;

-- 6. PRODUCTION RECORDS
-- Each record represents a daily production update.
CREATE TABLE production_records (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_item_id BIGINT UNSIGNED NOT NULL,
    production_date DATE NOT NULL,
    quantity_produced INT UNSIGNED NOT NULL,
    notes TEXT,
    recorded_by BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_production_order_item
        FOREIGN KEY (order_item_id) REFERENCES order_items(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_production_user
        FOREIGN KEY (recorded_by) REFERENCES users(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT chk_production_quantity
        CHECK (quantity_produced > 0),

    INDEX idx_production_item_date (order_item_id, production_date)
) ENGINE=InnoDB;

-- 7. MATERIALS
CREATE TABLE materials (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    material_code VARCHAR(50) NOT NULL UNIQUE,
    material_name VARCHAR(180) NOT NULL,
    unit VARCHAR(30) NOT NULL,
    minimum_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT chk_material_minimum_stock
        CHECK (minimum_stock >= 0)
) ENGINE=InnoDB;

-- 8. PRODUCT MATERIALS
-- Bill of materials: material quantity needed per product unit.
CREATE TABLE product_materials (
    product_id BIGINT UNSIGNED NOT NULL,
    material_id BIGINT UNSIGNED NOT NULL,
    quantity_per_unit DECIMAL(12,3) NOT NULL,

    PRIMARY KEY (product_id, material_id),

    CONSTRAINT fk_product_materials_product
        FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_product_materials_material
        FOREIGN KEY (material_id) REFERENCES materials(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT chk_quantity_per_unit
        CHECK (quantity_per_unit > 0)
) ENGINE=InnoDB;

-- 9. INVENTORY TRANSACTIONS
-- IN adds stock; OUT consumes or removes stock.
CREATE TABLE inventory_transactions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    material_id BIGINT UNSIGNED NOT NULL,
    transaction_type ENUM('IN', 'OUT') NOT NULL,
    quantity DECIMAL(12,3) NOT NULL,
    transaction_date DATE NOT NULL,
    order_item_id BIGINT UNSIGNED NULL,
    notes TEXT,
    recorded_by BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_inventory_material
        FOREIGN KEY (material_id) REFERENCES materials(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_inventory_order_item
        FOREIGN KEY (order_item_id) REFERENCES order_items(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_inventory_user
        FOREIGN KEY (recorded_by) REFERENCES users(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT chk_inventory_quantity
        CHECK (quantity > 0),

    INDEX idx_inventory_material_date (material_id, transaction_date),
    INDEX idx_inventory_order_item (order_item_id)
) ENGINE=InnoDB;

-- 10. PRODUCTION CAPACITY
-- Daily factory capacity in finished garment units.
CREATE TABLE production_capacity (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    daily_capacity_units INT UNSIGNED NOT NULL,
    effective_from DATE NOT NULL,
    effective_to DATE NULL,
    notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_daily_capacity
        CHECK (daily_capacity_units > 0),

    CONSTRAINT chk_capacity_dates
        CHECK (effective_to IS NULL OR effective_to >= effective_from),

    INDEX idx_capacity_dates (effective_from, effective_to)
) ENGINE=InnoDB;

-- 11. FACTORY CALENDAR
-- Record working days, weekly offs and special holidays.
CREATE TABLE factory_calendar (
    calendar_date DATE PRIMARY KEY,
    is_working_day BOOLEAN NOT NULL DEFAULT FALSE,
    description VARCHAR(255),
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
