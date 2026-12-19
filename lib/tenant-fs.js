/* ------------------------------------------------------------------------------
    File system access with separate storage folders per tenant

    Use this module instead of fs wherever files in /storage are accessed. All
    paths starting with 'storage' are redirected to the folder of the tenant of
    the current request. Nothing changes for the main tenant and for other paths.
   ------------------------------------------------------------------------------ */

const fs   = require('fs');
const path = require('path');
const { getStorageFolder } = require('./tenants');

const pathArguments = {
    appendFileSync : 1, existsSync   : 1, lstatSync : 1, mkdirSync  : 1, readFileSync : 1, readdir : 1, readdirSync : 1,
    renameSync     : 2, rm           : 1, rmSync    : 1, stat       : 1, statSync     : 1, unlinkSync : 1
};

function resolve(file) {

    if(typeof file !== 'string')     return file;
    if(!/^storage(\/|$)/.test(file)) return file;

    let folder = getStorageFolder();
    let result = folder + file.substring('storage'.length);
    let root   = path.resolve(folder);
    let full   = path.resolve(result);

    if(full !== root && !full.startsWith(root + path.sep)) throw new Error('Invalid file path');

    return result;

}

// Methods not listed above are missing on purpose: add them there including the number of path arguments
for(let method of Object.keys(pathArguments)) {
    module.exports[method] = function(...args) {
        for(let index = 0; index < pathArguments[method]; index++) args[index] = resolve(args[index]);
        return fs[method](...args);
    };
}

module.exports.resolve = resolve;
