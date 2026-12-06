// server side validation for the search form

const UNITS = ['celsius', 'fahrenheit'];
const DAYS = ['3', '5', '7'];

function checkCity(city) {
  if (city === '') return 'Please enter a city name';
  if (city.length < 2 || city.length > 50) return 'City name should be 2 to 50 characters long';
  if (!/^[A-Za-z .-]+$/.test(city)) return 'City name can only have letters, spaces, dot and hyphen';
  return null;
}

function validateSearch(req, res, next) {
  const form = {
    city: (req.body.city || '').trim().replace(/\s+/g, ' '),
    unit: req.body.unit || '',
    days: req.body.days || ''
  };

  const errors = {};

  const cityError = checkCity(form.city);
  if (cityError) errors.city = cityError;

  if (!UNITS.includes(form.unit)) errors.unit = 'Choose Celsius or Fahrenheit';
  if (!DAYS.includes(form.days)) errors.days = 'Choose 3, 5 or 7 days';

  if (Object.keys(errors).length > 0) {
    // show the form again with errors and the old values
    return res.status(400).render('index', { title: 'Home', errors, form });
  }

  req.form = form;
  next();
}

module.exports = { validateSearch, checkCity };
