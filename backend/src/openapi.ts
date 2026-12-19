const jsonBody = (schema: string) => ({
  required: true,
  content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } },
});

const bearer = [{ bearerAuth: [] }];
const success = { '200': { description: 'Request succeeded' }, '400': { description: 'Invalid request' }, '401': { description: 'Missing, invalid, or expired token' } };
const idParam = [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }];

const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'PrasuNova Interview Booking API',
    version: '1.0.0',
    description: 'TypeScript/Express API for candidate authentication and interview booking. Public sign-up always creates a candidate.',
  },
  servers: [{ url: 'http://localhost:3000', description: 'Local development API' }],
  tags: [
    { name: 'Authentication' },
    { name: 'Admin' },
    { name: 'Candidate bookings' },
    { name: 'Waitlist' },
    { name: 'Health' },
  ],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      RegisterRequest: { type: 'object', required: ['fullName', 'email', 'password'], properties: { fullName: { type: 'string', minLength: 2, maxLength: 100, example: 'Alex Candidate' }, email: { type: 'string', format: 'email', example: 'alex@example.com' }, password: { type: 'string', minLength: 10, maxLength: 128, example: 'ExamplePassword123!' } } },
      LoginRequest: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email', example: 'alex@example.com' }, password: { type: 'string', example: 'ExamplePassword123!' } } },
      EmailRequest: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email', example: 'alex@example.com' } } },
      ResetPasswordRequest: { type: 'object', required: ['token', 'password'], properties: { token: { type: 'string', description: 'Token printed to the API log in local development' }, password: { type: 'string', minLength: 10, maxLength: 128, example: 'NewExamplePassword123!' } } },
      InterviewerRequest: { type: 'object', required: ['name', 'email'], properties: { name: { type: 'string', minLength: 2, example: 'Jordan Interviewer' }, email: { type: 'string', format: 'email', example: 'jordan@example.com' } } },
      SlotRequest: { type: 'object', required: ['interviewerId', 'startAt', 'endAt'], properties: { interviewerId: { type: 'string', format: 'uuid' }, startAt: { type: 'string', format: 'date-time', example: '2027-01-15T09:00:00.000Z' }, endAt: { type: 'string', format: 'date-time', example: '2027-01-15T09:30:00.000Z' } } },
      BookRequest: { type: 'object', required: ['slotId'], properties: { slotId: { type: 'string', format: 'uuid' } } },
      RescheduleRequest: { type: 'object', required: ['slotId'], properties: { slotId: { type: 'string', format: 'uuid', description: 'ID of the new available slot' } } },
      SlotStatusRequest: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['AVAILABLE', 'CLOSED', 'WAITLIST_PENDING'] } } },
      ApiError: { type: 'object', properties: { success: { type: 'boolean', example: false }, error: { type: 'object', properties: { message: { type: 'string', example: 'Invalid request' } } } } },
    },
  },
  paths: {
    '/health': { get: { tags: ['Health'], summary: 'Check API health', responses: { '200': { description: 'API is running' } } } },
    '/api/auth/register': { post: { tags: ['Authentication'], summary: 'Register a candidate', description: 'The public endpoint ignores any role field; accounts are always candidates.', requestBody: jsonBody('RegisterRequest'), responses: { '201': { description: 'Candidate account created' }, '400': { description: 'Invalid fields' }, '409': { description: 'Email is already registered' } } } },
    '/api/auth/login': { post: { tags: ['Authentication'], summary: 'Log in', requestBody: jsonBody('LoginRequest'), responses: { '200': { description: 'Returns a 15-minute JWT and user profile' }, '400': { description: 'Invalid request' }, '401': { description: 'Invalid email or password' }, '429': { description: 'Too many login attempts' } } } },
    '/api/auth/logout': { post: { tags: ['Authentication'], summary: 'Log out and revoke the current token', security: bearer, responses: { ...success, '200': { description: 'Token revoked' } } } },
    '/api/auth/forgot-password': { post: { tags: ['Authentication'], summary: 'Request a password reset', description: 'Does not send email. A reset token is written to the API log.', requestBody: jsonBody('EmailRequest'), responses: { '200': { description: 'Reset request accepted' }, '400': { description: 'Invalid email' } } } },
    '/api/auth/reset-password': { post: { tags: ['Authentication'], summary: 'Reset password using a logged token', requestBody: jsonBody('ResetPasswordRequest'), responses: { '200': { description: 'Password changed' }, '400': { description: 'Token is invalid or expired' } } } },
    '/api/auth/me': { get: { tags: ['Authentication'], summary: 'Get current user', security: bearer, responses: { ...success, '200': { description: 'Authenticated account profile' } } } },
    '/api/admin/interviewers': {
      get: { tags: ['Admin'], summary: 'List interviewers', security: bearer, responses: { ...success, '200': { description: 'Interviewer list' }, '403': { description: 'Admin access required' } } },
      post: { tags: ['Admin'], summary: 'Create an interviewer', security: bearer, requestBody: jsonBody('InterviewerRequest'), responses: { '201': { description: 'Interviewer created' }, '400': { description: 'Invalid interviewer fields' }, '403': { description: 'Admin access required' }, '409': { description: 'Interviewer email already exists' } } },
    },
    '/api/admin/slots': {
      get: { tags: ['Admin'], summary: 'List interview slots', security: bearer, parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 100 } }, { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } }], responses: { ...success, '200': { description: 'Slot list' }, '403': { description: 'Admin access required' } } },
      post: { tags: ['Admin'], summary: 'Create an interview slot', description: 'Rejects past slots and overlaps for the same interviewer. Duration must be 15–240 minutes.', security: bearer, requestBody: jsonBody('SlotRequest'), responses: { '201': { description: 'Slot created' }, '400': { description: 'Invalid time or duration' }, '403': { description: 'Admin access required' }, '409': { description: 'Slot overlaps or duplicates an existing slot' } } },
    },
    '/api/admin/slots/{id}': { patch: { tags: ['Admin'], summary: 'Change slot status', security: bearer, parameters: idParam, requestBody: jsonBody('SlotStatusRequest'), responses: { ...success, '200': { description: 'Slot updated' }, '403': { description: 'Admin access required' }, '404': { description: 'Slot not found' } } } },
    '/api/admin/bookings': { get: { tags: ['Admin'], summary: 'List booking history', security: bearer, responses: { ...success, '200': { description: 'Bookings with candidate and interviewer details' }, '403': { description: 'Admin access required' } } } },
    '/api/admin/waitlist': { get: { tags: ['Admin'], summary: 'List waitlist entries', security: bearer, responses: { ...success, '200': { description: 'Waitlist history' }, '403': { description: 'Admin access required' } } } },
    '/api/admin/dashboard': { get: { tags: ['Admin'], summary: 'Get booking counts', security: bearer, responses: { ...success, '200': { description: 'Interviewer, available-slot, confirmed-booking, and waiting-candidate counts' }, '403': { description: 'Admin access required' } } } },
    '/api/slots/available': { get: { tags: ['Candidate bookings'], summary: 'List future available slots', security: bearer, parameters: [{ name: 'date', in: 'query', required: false, schema: { type: 'string', format: 'date', example: '2027-01-15' } }], responses: { ...success, '200': { description: 'Available slots' } } } },
    '/api/bookings': { post: { tags: ['Candidate bookings'], summary: 'Book an available slot', description: 'A candidate may have only one active booking. Concurrent requests for one slot cannot both succeed.', security: bearer, requestBody: jsonBody('BookRequest'), responses: { '201': { description: 'Booking confirmed' }, '400': { description: 'Invalid slot ID' }, '401': { description: 'Authentication required' }, '409': { description: 'Slot unavailable or candidate already has a booking' } } } },
    '/api/bookings/me': { get: { tags: ['Candidate bookings'], summary: 'List my active booking', security: bearer, responses: { ...success, '200': { description: 'Current candidate booking list' } } } },
    '/api/bookings/{id}': { get: { tags: ['Candidate bookings'], summary: 'Get a booking by ID', description: 'Candidates can only read their own booking; admins can read any booking.', security: bearer, parameters: idParam, responses: { ...success, '200': { description: 'Booking details' }, '403': { description: 'Not the booking owner' }, '404': { description: 'Booking not found' } } } },
    '/api/bookings/{id}/reschedule': { post: { tags: ['Candidate bookings'], summary: 'Reschedule my booking', security: bearer, parameters: idParam, requestBody: jsonBody('RescheduleRequest'), responses: { '200': { description: 'Booking rescheduled' }, '403': { description: 'Not the booking owner' }, '404': { description: 'Booking not found' }, '409': { description: 'New slot unavailable or conflict' } } } },
    '/api/bookings/{id}/cancel': { post: { tags: ['Candidate bookings'], summary: 'Cancel my booking', security: bearer, parameters: idParam, responses: { '200': { description: 'Booking cancelled; any waitlist assignment is queued' }, '403': { description: 'Not the booking owner' }, '404': { description: 'Booking not found' }, '409': { description: 'Booking is not active' } } } },
    '/api/waitlist/join': { post: { tags: ['Waitlist'], summary: 'Join the waitlist', description: 'Allowed only when no future available slots exist.', security: bearer, responses: { '201': { description: 'Waitlist entry created' }, '401': { description: 'Authentication required' }, '409': { description: 'Available interview slots exist' } } } },
    '/api/waitlist/me': {
      get: { tags: ['Waitlist'], summary: 'Get my current waitlist status', security: bearer, responses: { ...success, '200': { description: 'Current entry and position, or null if not queued' } } },
      delete: { tags: ['Waitlist'], summary: 'Leave the waitlist', security: bearer, responses: { ...success, '200': { description: 'Waiting entry cancelled' } } },
    },
  },
};

export default openapi;
