window.SidebarTabController = {
    init: function() {
        this.bindSidebarTabs();
        this.bindDesignSubtabs();
        this.bindOverlaySubtabs();
    },

    bindSidebarTabs: function() {
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.dataset.tab;
                btn.parentElement.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                const section = btn.closest('.sidebar-tabs');
                section.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
                section.querySelector(`#${target}`).classList.add('active');

                // Sync Overlay Library/List when tab is opened
                if (target === 'overlay-tab' && window.OverlayManager) {
                    window.OverlayManager.renderLibrary();
                    window.OverlayManager.renderList();
                }
            });
        });
    },

    bindDesignSubtabs: function() {
        document.querySelectorAll('.design-subtab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.dataset.designTab;
                document.querySelectorAll('.design-subtab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                document.querySelectorAll('.design-subtab-panel').forEach(p => p.classList.remove('active'));
                document.getElementById(target).classList.add('active');
            });
        });
    },

    bindOverlaySubtabs: function() {
        document.querySelectorAll('.ov-subtab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.dataset.ovTab;
                document.querySelectorAll('.ov-subtab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                document.querySelectorAll('.ov-subtab-panel').forEach(p => p.classList.remove('active'));
                document.getElementById(target).classList.add('active');
            });
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    window.SidebarTabController.init();
});
