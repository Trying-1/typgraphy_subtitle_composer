window.WorkspaceResizer = {
    isResizingSidebar: false,
    isResizingTimeline: false,

    init: function() {
        const sidebarResizer = document.getElementById('sidebar-resizer');
        const timelineResizer = document.getElementById('timeline-resizer');

        if (sidebarResizer) {
            sidebarResizer.addEventListener('mousedown', (e) => {
                this.isResizingSidebar = true;
                sidebarResizer.classList.add('active');
                document.body.style.cursor = 'col-resize';
                e.preventDefault();
            });
        }

        if (timelineResizer) {
            timelineResizer.addEventListener('mousedown', (e) => {
                this.isResizingTimeline = true;
                timelineResizer.classList.add('active');
                document.body.style.cursor = 'row-resize';
                e.preventDefault();
            });
        }

        document.addEventListener('mousemove', (e) => {
            if (this.isResizingSidebar) {
                const sidebarSection = document.querySelector('.mapped-timeline-section');
                if (sidebarSection) {
                    const newWidth = e.clientX - 15; 
                    const clampedWidth = Math.max(250, Math.min(600, newWidth));
                    sidebarSection.style.width = `${clampedWidth}px`;
                    setTimeout(() => { if (window.updateCanvasSize) window.updateCanvasSize(); }, 150);
                }
            }

            if (this.isResizingTimeline) {
                const timelinePane = document.getElementById('timeline-pane');
                if (timelinePane) {
                    const appHeight = document.documentElement.clientHeight;
                    const newHeight = appHeight - e.clientY;
                    const clampedHeight = Math.max(150, Math.min(appHeight * 0.8, newHeight));
                    timelinePane.style.height = `${clampedHeight}px`;
                    setTimeout(() => { if (window.updateCanvasSize) window.updateCanvasSize(); }, 150);
                }
            }
        });

        document.addEventListener('mouseup', () => {
            if (this.isResizingSidebar) {
                this.isResizingSidebar = false;
                if (sidebarResizer) sidebarResizer.classList.remove('active');
                document.body.style.cursor = '';
            }
            if (this.isResizingTimeline) {
                this.isResizingTimeline = false;
                if (timelineResizer) timelineResizer.classList.remove('active');
                document.body.style.cursor = '';
            }
        });
    }
};

window.addEventListener('DOMContentLoaded', () => {
    window.WorkspaceResizer.init();
});
