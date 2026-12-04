const app = require('./app');
const PORT = Number(process.env.PORT || 3000);

app.locals.ready
  .then(() => app.listen(PORT, () => console.log(`KoraNKM listening on ${PORT}`)))
  .catch((error) => {
    console.error('Startup failed:', error.message);
    process.exit(1);
  });
