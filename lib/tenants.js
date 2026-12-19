/* ------------------------------------------------------------------------------
    Serving multiple tenants with a single server

    The environment file used at server startup defines the main tenant. Further
    tenants are stored in /environments/tenants.json, maintained in page /tenants.

    The tenant is selected per user session, never for the whole server. For each
    request, req.app.locals contains the settings of the session's tenant, so all
    routes work with the matching tenant without further changes.

    - Every tenant has its own settings (workspace IDs etc.)
    - Files get stored in /storage for the main tenant and in
      /storage-tenants/<tenant> for all others (see lib/tenant-fs.js)
    - Secrets of the main tenant are never applied to other tenants
   ------------------------------------------------------------------------------ */

const fs   = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');

const ROOT         = path.resolve(__dirname, '..');

// Optional folder outside of the application for all data which must survive deployments (tenants.json, settings, storage)
const DATA_FOLDER  = process.env.DATA_FOLDER ? path.resolve(process.env.DATA_FOLDER) : '';
const DATA_ROOT    = DATA_FOLDER || ROOT;
const FILE_TENANTS = process.env.TENANTS_FILE || ((DATA_FOLDER === '') ? path.join(ROOT, 'environments', 'tenants.json') : path.join(DATA_FOLDER, 'tenants.json'));

const MAIN         = 'main';
const COOKIE       = 'plm-tenant';
const COOKIE_AGE   = 180 * 24 * 60 * 60 * 1000;
const THEMES       = ['light', 'dark', 'black', 'fusion', 'blue'];
const requests     = new AsyncLocalStorage();

let mainApp      = null;
let loadSettings = null;
let passcode     = '';
let tenants      = [];
let contexts     = {};


function init(app, settingsLoader, tenantsPasscode) {

    mainApp      = app;
    loadSettings = settingsLoader;
    passcode     = tenantsPasscode;
    tenants      = [];
    contexts     = {};

    if(DATA_FOLDER !== '') {
        fs.mkdirSync(path.join(DATA_FOLDER, 'settings'         ), { recursive : true });
        fs.mkdirSync(path.join(DATA_FOLDER, 'storage', 'images'), { recursive : true });
    }

    if(!fs.existsSync(FILE_TENANTS)) return;

    let list = JSON.parse(fs.readFileSync(FILE_TENANTS, 'utf8'));

    for(let entry of list) {
        let problem = validate(entry);
        if(problem === '') tenants.push(entry);
        else console.log('  !WARNING! Tenant ' + JSON.stringify(entry.id) + ' in tenants.json is ignored : ' + problem);
    }

}


/* ------------------------------------------------------------------------------
    TENANT DEFINITIONS
   ------------------------------------------------------------------------------ */
function getPasscode() {

    return passcode;

}
function getSettingsFiles() {

    let files = fs.readdirSync(path.join(ROOT, 'settings'));

    if(DATA_FOLDER !== '') files = files.concat(fs.readdirSync(path.join(DATA_FOLDER, 'settings')));

    return [...new Set(files)].filter(function(file) { return /^[\w.-]+\.js$/.test(file); });

}
function getSettingsPath(file) {

    // Files in the data folder have priority
    if(DATA_FOLDER !== '') {
        let fileData = path.join(DATA_FOLDER, 'settings', file);
        if(fs.existsSync(fileData)) return fileData;
    }

    return path.join(ROOT, 'settings', file);

}
function validate(entry) {

    if(!entry || typeof entry !== 'object')                                         return 'Invalid entry';
    if(!/^[a-z0-9][a-z0-9-]{0,39}$/.test(entry.id || ''))                           return 'The link name may only contain lower case letters, digits and hyphens';
    if(entry.id === MAIN)                                                           return 'The link name "' + MAIN + '" is reserved for the main tenant';
    if(typeof entry.name !== 'string' || entry.name.trim() === '' || entry.name.length > 80) return 'Enter a client name with up to 80 characters';
    if(!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(entry.tenant || ''))           return 'Enter the tenant name only, without .autodeskplm360.net';
    if(entry.clientId && !/^[A-Za-z0-9_-]{10,100}$/.test(entry.clientId))           return 'The Client ID is not valid';
    if(!getSettingsFiles().includes(entry.settings))                                return 'The settings file does not exist in folder /settings';
    if(entry.defaultTheme && !THEMES.includes(entry.defaultTheme))                  return 'The theme is not valid';

    return '';

}
function exists(id) {

    return (id === MAIN) || tenants.some(function(entry) { return entry.id === id; });

}
function getList() {

    // Secrets are not included, this list is sent to the browser

    let list = [{
        id           : MAIN,
        name         : 'Main tenant of this server',
        tenant       : mainApp.locals.tenant,
        clientId     : '',
        settings     : mainApp.locals.settings,
        defaultTheme : mainApp.locals.defaultTheme,
        isMain       : true
    }];

    for(let entry of tenants) {
        list.push({
            id           : entry.id,
            name         : entry.name,
            tenant       : entry.tenant,
            clientId     : entry.clientId     || '',
            settings     : entry.settings,
            defaultTheme : entry.defaultTheme || '',
            isMain       : false
        });
    }

    return list;

}
function save(data, isNew) {

    let index = tenants.findIndex(function(entry) { return entry.id === data.id; });

    if( isNew && index  > -1) return 'This link name is in use already';
    if(!isNew && index === -1) return 'This tenant does not exist any longer';

    // Keep properties which are maintained in the file only (i.e. adminClientSecret)
    let entry = Object.assign({}, (index > -1) ? tenants[index] : {}, {
        id           : String(data.id           || ''),
        name         : String(data.name         || '').trim(),
        tenant       : String(data.tenant       || '').trim().toLowerCase(),
        clientId     : String(data.clientId     || '').trim(),
        settings     : String(data.settings     || ''),
        defaultTheme : String(data.defaultTheme || '')
    });

    let problem = validate(entry);

    if(problem !== '') return problem;

    try { loadSettings(entry.settings); } catch(error) { return 'The settings file contains an error : ' + error.message; }

    let list = tenants.slice();

    if(index > -1) list[index] = entry; else list.push(entry);

    write(list);

    return '';

}
function remove(id) {

    if(id === MAIN || !exists(id)) return 'This tenant does not exist any longer';

    // Stored files are kept, they need to be deleted manually in /storage-tenants
    write(tenants.filter(function(entry) { return entry.id !== id; }));

    return '';

}
function write(list) {

    let fileTemp = FILE_TENANTS + '.tmp';

    fs.writeFileSync(fileTemp, JSON.stringify(list, null, 4), { mode : 0o600 });
    fs.renameSync(fileTemp, FILE_TENANTS);

    tenants  = list;
    contexts = {};

}


/* ------------------------------------------------------------------------------
    TENANT SPECIFIC VERSION OF THE EXPRESS APP
   ------------------------------------------------------------------------------ */
function getApp(id) {

    if(id === MAIN) return mainApp;
    if(contexts[id]) return contexts[id];

    let entry    = tenants.find(function(entry) { return entry.id === id; });
    let settings = loadSettings(entry.settings);
    let main     = mainApp.locals;
    let app      = Object.create(mainApp);
    let gateway  = entry.vaultGateway || '';

    if(gateway !== '' && gateway.indexOf('http') < 0) gateway = 'https://' + gateway + '.vg.autodesk.com';

    app.locals = Object.assign(Object.create(null), main, {
        tenantId          : id,
        tenant            : entry.tenant,
        tenantLink        : 'https://' + entry.tenant + '.autodeskplm360.net',
        clientId          : entry.clientId          || main.clientId,
        settings          : entry.settings,
        defaultTheme      : entry.defaultTheme      || main.defaultTheme,
        fusionConnected   : entry.fusionConnected   || false,
        adminClientId     : entry.adminClientId     || '',
        adminClientSecret : entry.adminClientSecret || '',
        ssaAccountId      : entry.ssaAccountId      || '',
        ssaKeyId          : entry.ssaKeyId          || '',
        ssaPrivateKey     : entry.ssaPrivateKey     || '',
        vaultGateway      : gateway,
        vaultName         : entry.vaultName         || '',
        vaultViewer       : entry.vaultViewer       || false,
        monitoringSecret  : '',
        bomCache          : {},
        hubId             : '',
        common            : settings.common,
        applications      : settings.applications,
        menu              : settings.menu,
        server            : settings.server,
        chrome            : settings.chrome,
        colors            : settings.colors
    });

    fs.mkdirSync(path.join(DATA_ROOT, 'storage-tenants', entry.tenant, 'images'), { recursive : true });

    contexts[id] = app;

    return app;

}


/* ------------------------------------------------------------------------------
    SELECT TENANT OF CURRENT REQUEST
   ------------------------------------------------------------------------------ */
function getCookie(req) {

    let match = (req.headers.cookie || '').match(/(?:^|;\s*)plm-tenant=([a-z0-9-]+)(?:;|$)/);

    return (match === null) ? '' : match[1];

}
function middleware(req, res, next) {

    let id = req.session.tenantId;

    if(typeof id === 'undefined') {

        // New session: continue with the tenant used last in this browser.
        // A session being logged in without tenantId belongs to the main tenant.
        let last = getCookie(req);

        id = MAIN;

        if(!req.session.headers && last !== '' && last !== MAIN && exists(last)) {
            id = last;
            setSession(req, id);
        }

    } else if(!exists(id) || req.session.tenantName !== getTenantName(id)) {

        // Tenant was removed or changed: never continue with the login of one tenant in another one
        res.clearCookie(COOKIE);
        return req.session.destroy(function() {
            res.status(410).send('This tenant is not available any longer. Please reload the page.');
        });

    }

    let app;

    try { app = getApp(id); } catch(error) { return next(error); }

    Object.defineProperty(req, 'app', { value : app, configurable : true });

    requests.run({ id : id, tenant : app.locals.tenant }, next);

}

// Pages send the tenant they were opened with. If the tenant was changed meanwhile in another tab,
// requests must not be processed, they would read or change data in the wrong tenant
function rejectOtherTenant(req, res, next) {

    let expected = req.headers['x-plm-tenant-id'];

    if(typeof expected === 'undefined' || expected === getId(req)) return next();

    res.status(409).json({ error : true, data : [], message : 'The tenant was changed in another browser tab. Please reload this page.' });

}
function select(req, res, id, callback) {

    if(id === getId(req)) {
        setCookie(res, id);
        return callback();
    }

    let isTenantsAdmin = (req.session.tenantsAdmin === true);

    // Start with a new session: login, cache and user information of the former tenant must not be reused
    req.session.regenerate(function(error) {

        if(error) return callback(error);

        setSession(req, id);

        if(isTenantsAdmin) req.session.tenantsAdmin = true;

        setCookie(res, id);

        req.session.save(callback);

    });

}
function setSession(req, id) {

    req.session.tenantId   = id;
    req.session.tenantName = getTenantName(id);

}
function getTenantName(id) {

    if(id === MAIN) return mainApp.locals.tenant;

    return tenants.find(function(entry) { return entry.id === id; }).tenant;

}
function setCookie(res, id) {

    if(id === MAIN) res.clearCookie(COOKIE);
    else res.cookie(COOKIE, id, { httpOnly : true, sameSite : 'lax', maxAge : COOKIE_AGE });

}
function getId(req) {

    return req.app.locals.tenantId;

}
function mainTenantOnly(req, res, next) {

    if(getId(req) === MAIN) return next();

    res.status(404).json({ error : true, data : [], message : 'Not available for this tenant' });

}


/* ------------------------------------------------------------------------------
    STORAGE FOLDER OF CURRENT TENANT
   ------------------------------------------------------------------------------ */
function getStorageFolder() {

    let current = requests.getStore();

    // Without knowing the tenant, files could end up in the folder of another one
    if(typeof current === 'undefined') throw new Error('Cannot access storage without tenant');

    let folder = (current.id === MAIN) ? 'storage' : 'storage-tenants/' + current.tenant;

    return (DATA_FOLDER === '') ? folder : path.join(DATA_FOLDER, folder);

}


module.exports = { MAIN, DATA_ROOT, init, getPasscode, getList, getSettingsFiles, getSettingsPath, exists, save, remove, middleware, rejectOtherTenant, select, getId, mainTenantOnly, getStorageFolder };
