let data    = {};
let editing = null;

$(document).ready(function() {

    $('#unlock').submit(function(e) {
        e.preventDefault();
        $('#unlock-error').text('');
        post('unlock', { passcode : $('#passcode').val() }, '#unlock-error', function() { document.location.reload(); });
    });

    if($('#list').length === 0) return;

    $('#lock'  ).click(function() { post('lock', {}, '#list-error', function() { document.location.reload(); }); });
    $('#add'   ).click(function() { openEditor(null); });
    $('#cancel').click(function() { $('#editor')[0].close(); });

    $('#editor-form').submit(function(e) {

        e.preventDefault();
        $('#editor-error').text('');

        post('save', {
            isNew        : (editing === null),
            id           : $('#id').val().trim(),
            name         : $('#name').val(),
            tenant       : $('#tenant').val().trim().replace(/^https?:\/\//i, '').replace(/\.autodeskplm360\.net.*$/i, ''),
            settings     : $('#settings').val(),
            clientId     : $('#client-id').val(),
            defaultTheme : $('#theme').val()
        }, '#editor-error', function() {
            $('#editor')[0].close();
            refresh();
        });

    });

    refresh();

});

function post(action, body, errorSelector, callback) {

    $.ajax({
        type        : 'POST',
        url         : '/tenants/' + action,
        contentType : 'application/json',
        data        : JSON.stringify(body)
    }).done(callback).fail(function(response) {
        $(errorSelector).text(response.responseJSON?.message || 'The server did not respond. Please try again.');
    });

}
function refresh() {

    $('#list-error').text('');

    $.getJSON('/tenants/list').done(function(response) {

        data = response;

        $('#list').empty();
        for(let tenant of data.tenants) insertTenant(tenant);

    }).fail(function(response) {
        $('#list-error').text(response.responseJSON?.message || 'The list could not be loaded.');
    });

}
function insertTenant(tenant) {

    let isCurrent   = (tenant.id === data.current);
    let link        = data.baseUrl + '/tenant/' + tenant.id;
    let elemTenant  = $('<div></div>').appendTo('#list').addClass('tenant').toggleClass('current', isCurrent);
    let elemInfo    = $('<div></div>').appendTo(elemTenant).addClass('info');
    let elemName    = $('<div></div>').appendTo(elemInfo).addClass('name').text(tenant.name);
    let elemButtons = $('<div></div>').appendTo(elemTenant).addClass('buttons');

    if(isCurrent) $('<span></span>').appendTo(elemName).addClass('badge').text('In use');

    $('<div></div>').appendTo(elemInfo).addClass('meta').text(tenant.tenant + '.autodeskplm360.net  ·  ' + tenant.settings);
    if(!tenant.isMain) $('<div></div>').appendTo(elemInfo).addClass('meta').text(link);

    if(!tenant.isMain) {

        addButton(elemButtons, 'Copy link', function() {
            let elemButton = $(this);
            navigator.clipboard.writeText(link).then(function() {
                elemButton.text('Copied');
                setTimeout(function() { elemButton.text('Copy link'); }, 1500);
            }, function() { window.prompt('Link for ' + tenant.name, link); });
        });

        addButton(elemButtons, 'Edit', function() { openEditor(tenant); });

        if(!isCurrent) addButton(elemButtons, 'Remove', function() {
            if(!window.confirm('Remove ' + tenant.name + ' from this server?\n\nThe link will stop working for this client. No data in Fusion Manage is changed.')) return;
            post('remove', { id : tenant.id }, '#list-error', refresh);
        });

    }

    addButton(elemButtons, isCurrent ? 'Open apps' : 'Switch', function() {
        post('switch', { id : tenant.id }, '#list-error', function() { document.location.href = '/start'; });
    }).addClass('primary');

}
function addButton(elemParent, label, callback) {

    return $('<button></button>').appendTo(elemParent).attr('type', 'button').text(label).click(callback);

}
function openEditor(tenant) {

    editing = tenant;

    $('#settings').empty();
    for(let file of data.settings) $('<option></option>').appendTo('#settings').attr('value', file).text(file);

    $('#editor-title').text((tenant === null) ? 'Add tenant' : 'Edit tenant');
    $('#editor-error').text('');
    $('#base-url'    ).text(data.baseUrl.replace(/^https?:\/\//, '') + '/tenant/');
    $('#name'        ).val(tenant?.name         || '');
    $('#tenant'      ).val(tenant?.tenant       || '');
    $('#id'          ).val(tenant?.id           || '').prop('disabled', tenant !== null);
    $('#settings'    ).val(tenant?.settings     || data.settings[0]);
    $('#client-id'   ).val(tenant?.clientId     || '');
    $('#theme'       ).val(tenant?.defaultTheme || '');

    $('#editor')[0].showModal();

}
