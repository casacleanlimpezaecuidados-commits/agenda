const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { roleMiddleware } = require('../middleware/role');
const { list, create, update, remove } = require('../controllers/userController');

// Todas as rotas exigem autenticação + perfil admin
router.use(authMiddleware);
router.use(roleMiddleware('admin'));

router.get('/', list);
router.post('/', create);
router.put('/:id', update);
router.delete('/:id', remove);

module.exports = router;