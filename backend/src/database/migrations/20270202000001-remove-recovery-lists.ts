import { QueryInterface } from "sequelize";

// Recuperação left the screens (01/12): the contact lists its screen made ("Recuperação 26/11/2026 · ...") stayed in the list picker of
// the campaigns. The ones no campaign used are removed (their people go with them, the contacts and leads stay); a list a campaign
// already sent to stays, so the history of that campaign keeps its public.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`DELETE FROM "ContactListItems" WHERE "contactListId" IN (
        SELECT l.id FROM "ContactLists" l WHERE l.name LIKE 'Recuperação %'
          AND NOT EXISTS (SELECT 1 FROM "Campaigns" c WHERE c."contactListId" = l.id))`);
    await queryInterface.sequelize.query(`DELETE FROM "ContactLists" l WHERE l.name LIKE 'Recuperação %'
        AND NOT EXISTS (SELECT 1 FROM "Campaigns" c WHERE c."contactListId" = l.id)`);
  },
  down: async () => {
    // the lists are not made again (Recuperação has no screen)
  }
};
