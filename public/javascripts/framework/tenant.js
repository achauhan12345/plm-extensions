/* ------------------------------------------------------------------------------
    Protects pages of one tenant when the tenant gets switched in another tab

    All tabs of a browser share the same session. Once the tenant is changed, the
    pages still opened with the former tenant get blocked, as they would read and
    save data in the wrong tenant otherwise.
   ------------------------------------------------------------------------------ */
(function() {

    const key = 'plm-tenant-id';

    // Read when needed, as the page defines this variable after loading this file
    function getPageTenant() { return (typeof tenantId === 'undefined') ? '' : tenantId; }

    $.ajaxPrefilter(function(options, originalOptions, jqXHR) {
        if(!options.crossDomain && getPageTenant() !== '') jqXHR.setRequestHeader('X-PLM-Tenant-Id', getPageTenant());
    });

    $(document).ajaxError(function(event, jqXHR) {
        if(jqXHR.status === 409 || jqXHR.status === 410) blockPage();
    });

    window.addEventListener('storage', function(event) {
        if(event.key === key && event.newValue !== null && event.newValue !== getPageTenant()) blockPage();
    });

    $(document).ready(function() {
        try { if(getPageTenant() !== '') localStorage.setItem(key, getPageTenant()); } catch(error) {}
    });

    function blockPage() {

        if($('#tenant-changed').length > 0) return;

        let elemBlock = $('<div></div>').appendTo('body').attr('id', 'tenant-changed').css({
            position : 'fixed', inset : '0px', 'z-index' : 100000, background : 'rgba(0,0,0,0.75)', color : '#ffffff',
            display : 'flex', 'flex-direction' : 'column', 'align-items' : 'center', 'justify-content' : 'center', gap : '20px'
        });

        $('<div></div>').appendTo(elemBlock).css({ 'font-size' : '22px', 'font-weight' : 600 }).text('Tenant changed');
        $('<div></div>').appendTo(elemBlock).text('A different tenant was opened in another tab. This page can no longer be used.');
        $('<button></button>').appendTo(elemBlock).text('Go to start page').css({ padding : '10px 20px', cursor : 'pointer', font : 'inherit' })
            .click(function() { document.location.href = '/landing'; }).focus();

    }

})();
