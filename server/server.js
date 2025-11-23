require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const port = process.env.PORT || 8080;

const staticPath = path.join(__dirname, 'dist');
const publicPath = path.join(__dirname, 'public');

// Limit body size to 50mb
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve index.html
app.get('/', (req, res) => {
    const placeholderPath = path.join(publicPath, 'placeholder.html');
    const indexPath = path.join(staticPath, 'index.html');

    fs.access(indexPath, fs.constants.R_OK, (err) => {
        if (err) {
            console.log('LOG: index.html not found. Serving placeholder.');
            return res.sendFile(placeholderPath);
        }
        console.log("LOG: Serving index.html");
        res.sendFile(indexPath);
    });
});

app.use('/public', express.static(publicPath));
app.use(express.static(staticPath));

// Start the HTTP server
const server = app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
});
