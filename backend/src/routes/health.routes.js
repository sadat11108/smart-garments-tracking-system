const express = require('express');
const db = require('../config/database');

const router = express.Router();

router.get('/', async (req, res) => {
    try {
        await db.query('SELECT 1');

        res.status(200).json({
            success: true,
            message: 'Backend and database are working.',
            services: {
                backend: 'online',
                database: 'connected'
            }
        });

    } catch (error) {
        console.error('Database health check failed:', error.message);

        res.status(503).json({
            success: false,
            message: 'Backend is running, but database is unavailable.',
            services: {
                backend: 'online',
                database: 'disconnected'
            }
        });
    }
});

module.exports = router;