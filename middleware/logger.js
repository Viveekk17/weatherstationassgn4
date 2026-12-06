// logs method, url, status and time taken for each request
function logger(req, res, next) {
  const start = Date.now();

  res.on('finish', () => {
    const ms = Date.now() - start;
    const time = new Date().toLocaleTimeString('en-IN');
    console.log(time + ' ' + req.method + ' ' + req.originalUrl + ' ' + res.statusCode + ' ' + ms + 'ms');
  });

  next();
}

module.exports = logger;
