// SkyCast - Weather Forecast app using Node.js and Express
// Singh Vivek Sunilkumar (202401110015)

const express = require('express');
const path = require('path');

const logger = require('./middleware/logger');
const weatherRoutes = require('./routes/weather');

const app = express();
const PORT = process.env.PORT || 3000;

// view engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// middleware
app.use(logger);
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// health check for Render
app.get('/health', (req, res) => {
  res.json({ status: 'up', uptime: Math.round(process.uptime()) + 's' });
});

// main routes
app.use('/', weatherRoutes);

// 404 - no route matched
app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Not Found',
    code: 404,
    message: 'The page ' + req.originalUrl + ' does not exist.'
  });
});

// error handler (4 arguments)
app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  const code = err.status || 500;

  if (req.originalUrl.startsWith('/api/')) {
    return res.status(code).json({ error: err.message });
  }

  res.status(code).render('error', {
    title: 'Error',
    code: code,
    message: code === 500 ? 'Something went wrong on the server.' : err.message
  });
});

app.listen(PORT, () => {
  console.log('Server started on port ' + PORT);
});
