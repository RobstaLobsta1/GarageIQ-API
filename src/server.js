const express = require('express');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: 64000 }));

app.get('/', (req, res) => {
  res.json({ app: 'GarageIQ API', status: 'running' });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

require('./sessions').attach(app);
require('./ai')(app);

app.use((error, req, res, next) => {
  console.error('[http]', req.method, req.path, error.message);
  res.status(error.type === 'entity.too.large' ? 413 : 400).json({ error: 'Invalid or oversized JSON request.' });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`GarageIQ API listening on port ${port}`);
});
