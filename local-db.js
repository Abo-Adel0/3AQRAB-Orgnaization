const { PGlite } = require("@electric-sql/pglite");
module.exports = function local(dir) {
  const database = new PGlite(dir);
  require("./db").setTestAdapter(database);
  return database;
};
