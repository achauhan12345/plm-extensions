const express = require('express');
const crypto  = require('crypto');
const router  = express.Router();
const tenants = require('../lib/tenants');

const MAX_FAILURES = 5;
const LOCK_TIME    = 5 * 60 * 1000;
const failures     = {};


/* ------------------------------------------------------------------------------
    TENANT LINKS TO BE SHARED WITH CLIENTS
    /tenant/<id>                 opens the landing page
    /tenant/<id>/portal?...      opens the given application
   ------------------------------------------------------------------------------ */
router.get('/tenant/:id{/*page}', function(req, res, next) {

    let id = req.params.id;

    if(!tenants.exists(id)) return next();

    // Rebuild the target out of its segments, so it always remains a page of this server
    let segments = (req.params.page || []).filter(function(segment) { return segment !== ''; });
    let query    = req.url.indexOf('?');
    let target   = '/' + segments.map(encodeURIComponent).join('/') + ((query < 0) ? '' : req.url.substring(query));

    tenants.select(req, res, id, function(error) {
        if(error) return next(error);
        res.redirect(target);
    });

});


/* ------------------------------------------------------------------------------
    TENANT ADMINISTRATION
    Requires the passcode defined by tenantsPasscode in the environment file
   ------------------------------------------------------------------------------ */
router.get('/tenants', function(req, res) {

    res.render('framework/tenants', {
        title      : 'Graitec PLM Client Tenants',
        theme      : (typeof req.query.theme === 'undefined') ? req.app.locals.defaultTheme : req.query.theme,
        configured : (tenants.getPasscode() !== ''),
        unlocked   : (req.session.tenantsAdmin === true)
    });

});
router.post('/tenants/unlock', function(req, res) {

    let passcode = tenants.getPasscode();
    let now      = Date.now();
    let client   = getClientAddress(req);
    let failed   = failures[client];

    if(passcode === '') return sendError(res, 503, 'No passcode is configured on this server');

    if(failed && failed.until < now) { delete failures[client]; failed = undefined; }
    if(failed && failed.count >= MAX_FAILURES) return sendError(res, 429, 'Too many attempts. Please try again in 5 minutes.');

    if(!isEqual(String(req.body?.passcode || ''), passcode)) {
        failures[client] = { count : (failed ? failed.count : 0) + 1, until : now + LOCK_TIME };
        return sendError(res, 401, 'The passcode is not correct');
    }

    delete failures[client];

    req.session.tenantsAdmin = true;

    res.json({ error : false });

});

router.use('/tenants', function(req, res, next) {

    if(tenants.getPasscode() !== '' && req.session.tenantsAdmin === true) return next();

    sendError(res, 401, 'Please enter the passcode again');

});

router.post('/tenants/lock', function(req, res) {

    delete req.session.tenantsAdmin;
    res.json({ error : false });

});
router.get('/tenants/list', function(req, res) {

    res.json({
        error    : false,
        current  : tenants.getId(req),
        tenants  : tenants.getList(),
        settings : tenants.getSettingsFiles(),
        baseUrl  : req.app.locals.redirectUri.split('/callback')[0]
    });

});
router.post('/tenants/save', function(req, res) {

    sendResult(res, tenants.save(req.body || {}, req.body?.isNew === true));

});
router.post('/tenants/remove', function(req, res) {

    let id = req.body?.id;

    if(id === tenants.getId(req)) return sendError(res, 400, 'Switch to another tenant before removing this one');

    sendResult(res, tenants.remove(id));

});
router.post('/tenants/switch', function(req, res, next) {

    let id = req.body?.id;

    if(typeof id !== 'string' || !tenants.exists(id)) return sendError(res, 404, 'This tenant does not exist any longer');

    tenants.select(req, res, id, function(error) {
        if(error) return next(error);
        res.json({ error : false });
    });

});


function getClientAddress(req) {

    // On Azure App Service, all requests arrive from its load balancer, which appends the address of the client
    let forwarded = req.headers['x-forwarded-for'];

    if(process.env.WEBSITE_SITE_NAME && forwarded) return forwarded.split(',').pop().trim().replace(/:\d+$/, '');

    return req.socket.remoteAddress;

}
function isEqual(a, b) {

    let hash = function(value) { return crypto.createHash('sha256').update(value).digest(); };

    return crypto.timingSafeEqual(hash(a), hash(b));

}
function sendResult(res, message) {

    if(message === '') res.json({ error : false }); else sendError(res, 400, message);

}
function sendError(res, status, message) {

    res.status(status).json({ error : true, message : message });

}


module.exports = router;
