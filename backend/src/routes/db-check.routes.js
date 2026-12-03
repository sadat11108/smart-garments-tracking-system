const express = require('express');
const db = require('../config/database');

const router = express.Router();

router.get('/', async (req, res) => {
    try {
        const [database] = await db.query(
            'SELECT DATABASE() AS database_name'
        );

        const [tables] = await db.query('SHOW TABLES');

        res.json({
            success: true,
            database: database[0].database_name,
            tableCount: tables.length,
            tables: tables.map(row => Object.values(row)[0])
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: 'Database inspection failed.'
        });
    }
});

module.exports = router;