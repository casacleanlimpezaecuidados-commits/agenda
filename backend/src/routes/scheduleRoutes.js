const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { roleMiddleware } = require('../middleware/role');
const {
  list,
  create,
  createRecurring,
  updateStatus,
  replaceEmployee,
  replaceEmployeePermanent,
  updateRecurrenceDays,
  getReport,
  getById,
  update,
  remove,
  removeByClient,
  endService,
  sendDailyScheduleWhatsApp
} = require('../controllers/scheduleController');

router.use(authMiddleware);

router.get('/', list);
router.get('/report', getReport);
router.post('/', roleMiddleware('admin', 'supervisor'), create);
router.post('/recurring', roleMiddleware('admin', 'supervisor'), createRecurring);
router.post('/replace-employee', roleMiddleware('admin', 'supervisor'), replaceEmployee);
router.post('/replace-employee-permanent', roleMiddleware('admin', 'supervisor'), replaceEmployeePermanent);
router.post('/update-recurrence-days', roleMiddleware('admin', 'supervisor'), updateRecurrenceDays);
router.post('/send-whatsapp', roleMiddleware('admin', 'supervisor'), sendDailyScheduleWhatsApp);
router.post('/end-service', roleMiddleware('admin', 'supervisor'), endService);
router.delete('/client/:client_id', roleMiddleware('admin', 'supervisor'), removeByClient);
router.get('/:id', getById);
router.put('/:id', roleMiddleware('admin', 'supervisor'), update);
router.delete('/:id', roleMiddleware('admin'), remove);
router.patch('/:id/status', updateStatus);

module.exports = router;