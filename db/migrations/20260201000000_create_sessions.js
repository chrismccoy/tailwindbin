exports.up = async (knex) => {
  await knex.schema.createTable("sessions", (t) => {
    t.string("sid").primary();
    t.text("data").notNullable();
    t.bigInteger("expires_at").notNullable();

    t.index("expires_at");
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists("sessions");
};
