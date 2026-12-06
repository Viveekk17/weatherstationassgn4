const express = require('express');
const { validateSearch, checkCity } = require('../middleware/validate');
const { getForecast } = require('../services/weather');

const router = express.Router();

// last 10 searches, kept in memory
const history = [];

// home page with the search form
router.get('/', (req, res) => {
  res.render('index', {
    title: 'Home',
    errors: {},
    form: { city: '', unit: 'celsius', days: '5' }
  });
});

// form submit
router.post('/forecast', validateSearch, async (req, res, next) => {
  const { city, unit, days } = req.form;

  try {
    const data = await getForecast(city, unit, days);

    history.unshift({ city: data.place, at: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) });
    if (history.length > 10) history.pop();

    res.render('forecast', { title: data.place, data, days });
  } catch (err) {
    if (err.status === 404) {
      // city not found -> back to the form with a message
      return res.status(404).render('index', {
        title: 'Home',
        errors: { city: err.message },
        form: req.form
      });
    }
    next(err);
  }
});

// someone opens /forecast directly in the browser
router.get('/forecast', (req, res) => {
  res.redirect('/');
});

// recent searches
router.get('/history', (req, res) => {
  res.render('history', { title: 'Recent Searches', history });
});

// JSON api, example: /api/weather/Mumbai
router.get('/api/weather/:city', async (req, res, next) => {
  const city = req.params.city.trim();
  const problem = checkCity(city);
  if (problem) {
    return res.status(400).json({ error: problem });
  }

  try {
    const data = await getForecast(city, 'celsius', '3');
    res.json(data);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
