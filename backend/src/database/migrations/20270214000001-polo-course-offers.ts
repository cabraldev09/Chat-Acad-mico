import { QueryInterface, DataTypes } from "sequelize";

// What each polo may sell under the new EAD regulation: the courses and the formats (ead, semipresencial) the polo is authorized to offer.
// It is opt-in: a polo with no row keeps selling everything (services/PoloServices/Offers.ts). One row per polo, course and format.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("PoloCourseOffers", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      poloId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Polos", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      courseId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Courses", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      modality: { type: DataTypes.STRING(20), allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("PoloCourseOffers", ["poloId", "courseId", "modality"], { unique: true, name: "polo_course_offers_unique" });
    await q.addIndex("PoloCourseOffers", ["courseId"], { name: "polo_course_offers_course" });
    await q.sequelize.query(`ALTER TABLE "PoloCourseOffers" ADD CONSTRAINT polo_course_offers_modality CHECK (modality IN ('ead', 'semipresencial'))`);
  },
  // migracao-destrutiva-aprovada: desfaz só a tabela criada acima (nova, sem dados de outras partes)
  down: async (q: QueryInterface) => {
    await q.dropTable("PoloCourseOffers");
  }
};
