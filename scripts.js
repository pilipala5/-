// ==UserScript==
// @name         网课自动刷课助手-纯净稳定版v3.0
// @namespace    http://tampermonkey.net/
// @version      3.0
// @description  自动播放 -> 播完 -> 下一小节；整门课满进度后返回列表并继续下一门课程（过滤左侧“课程学习”导航 + 支持分页）
// @author       Gemini & User
// @match        *://study.enaea.edu.cn/circleIndexRedirect.do*action=toNewMyClass*
// @match        *://study.enaea.edu.cn/viewerforccvideo.do*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    window.__EnaeaAutoHelperVersion = '3.0';
    console.log('[AutoCourse] v3.0 loaded, url =', location.href);

    var currentIndex = -1;
    var monitorTimer = null;

    // ===================== 公共工具 =====================

    function parseProgressText(text) {
        text = (text || '').trim();
        var percent = 0;
        var m = text.match(/(\d+)\s*%/);
        if (m) percent = parseInt(m[1], 10);
        var completed = (text.indexOf('已完成') > -1) || percent >= 100;
        return { text: text, percent: percent, completed: completed };
    }

    function isActiveTitle(element) {
        if (!element) return false;
        var color = window.getComputedStyle(element).color;
        if (color.indexOf('255') > -1 && color.indexOf('0, 0') > -1) return true;
        var children = element.querySelectorAll('*');
        for (var i = 0; i < children.length; i++) {
            var childColor = window.getComputedStyle(children[i]).color;
            if (childColor.indexOf('255') > -1 && childColor.indexOf('0, 0') > -1) return true;
        }
        return false;
    }

    // ===================== 课程内小节（右侧列表） =====================

    function getCourseItems() {
        return document.querySelectorAll('.cvtb-MCK-CsCt-info');
    }

    function getProgressInfo(item) {
        if (!item) return { text: '', percent: 0, completed: false };
        var el = item.querySelector('.cvtb-MCK-CsCt-studyProgress');
        var text = el ? el.innerText.trim() : '';
        return parseProgressText(text);
    }

    function findFirstUnfinishedIndex(items) {
        for (var i = 0; i < items.length; i++) {
            var info = getProgressInfo(items[i]);
            if (!info.completed) return i;
        }
        return -1;
    }

    function isAllFinished() {
        var items = getCourseItems();
        if (!items.length) return false;
        for (var i = 0; i < items.length; i++) {
            if (!getProgressInfo(items[i]).completed) return false;
        }
        return true;
    }

    function playItemByIndex(idx) {
        var items = getCourseItems();
        if (!items.length || idx < 0 || idx >= items.length) return false;

        var item = items[idx];
        var clickable = item.querySelector('.cvtb-MCK-CsCt-title') || item;
        clickable.click();
        currentIndex = idx;

        var info = getProgressInfo(item);
        console.log('[AutoCourse] 播放第', (idx + 1), '集, 进度 =', info.text);
        return true;
    }

    // ===================== 返回课程列表 =====================

    function goToCourseList() {
        var link = document.querySelector('a[href*="circleIndexRedirect"][href*="action=toNewMyClass"]');
        if (link) {
            console.log('[AutoCourse] 返回：点击页面上的课程列表链接');
            link.click();
            return;
        }

        var saved = localStorage.getItem('enaea_course_list_url');
        if (saved) {
            console.log('[AutoCourse] 返回：使用缓存URL =', saved);
            location.href = saved;
            return;
        }

        if (document.referrer &&
            document.referrer.indexOf('circleIndexRedirect.do') > -1 &&
            document.referrer.indexOf('action=toNewMyClass') > -1) {
            console.log('[AutoCourse] 返回：使用 referrer =', document.referrer);
            location.href = document.referrer;
            return;
        }

        var base = location.origin || 'https://study.enaea.edu.cn';
        var target = base + '/circleIndexRedirect.do?action=toNewMyClass';
        console.log('[AutoCourse] 返回：使用兜底URL =', target);
        location.href = target;
    }

    // ===================== 视频页逻辑 =====================

    function initCoursePage() {
        setTimeout(function () {
            if (isAllFinished()) {
                console.log('[AutoCourse] 本课程所有小节已 100%，准备返回列表');
                setTimeout(goToCourseList, 2000);
            } else {
                var items = getCourseItems();
                if (!items.length) return;
                var idx = findFirstUnfinishedIndex(items);
                if (idx === -1) {
                    console.log('[AutoCourse] 没找到未完成小节');
                    return;
                }
                playItemByIndex(idx);
            }
        }, 2000);
    }

    function gotoNextUnfinishedAfterCurrent() {
        var items = getCourseItems();
        if (!items.length) {
            goToCourseList();
            return false;
        }

        var i, info;
        for (i = currentIndex + 1; i < items.length; i++) {
            info = getProgressInfo(items[i]);
            if (!info.completed) return playItemByIndex(i);
        }

        if (currentIndex === -1) {
            for (i = 0; i < items.length; i++) {
                var title = items[i].querySelector('.cvtb-MCK-CsCt-title');
                if (isActiveTitle(title)) {
                    currentIndex = i;
                    break;
                }
            }
        }

        var idx = findFirstUnfinishedIndex(items);
        if (idx !== -1) return playItemByIndex(idx);

        console.log('[AutoCourse] 当前课程所有小节已完成，返回列表');
        setTimeout(goToCourseList, 2000);
        return false;
    }

    function startMonitor() {
        if (monitorTimer) clearInterval(monitorTimer);
        monitorTimer = setInterval(function () {
            var video = document.querySelector('video');
            if (!video) return;

            if (video.paused && !video.ended) {
                console.log('[AutoCourse] 视频暂停，尝试播放');
                video.muted = true;
                video.play().catch(function () { });
            }

            if (video.ended) {
                console.log('[AutoCourse] 当前小节播放结束，查找下一小节');
                clearInterval(monitorTimer);
                monitorTimer = null;
                setTimeout(function () {
                    var jumped = gotoNextUnfinishedAfterCurrent();
                    if (jumped) setTimeout(startMonitor, 4000);
                }, 2000);
            }
        }, 2000);
    }

    // ===================== 列表页逻辑（支持分页） =====================

    function autoEnterFromList() {
        // 记录当前列表 URL，供返回使用
        try {
            localStorage.setItem('enaea_course_list_url', location.href);
            console.log('[AutoCourse] 列表页：记录URL =', location.href);
        } catch (e) {
            console.log('[AutoCourse] 列表页：写 localStorage 失败', e);
        }

        // 真正的扫描逻辑，支持翻页
        function scanPage(loopDepth) {
            loopDepth = loopDepth || 0;
            if (loopDepth > 10) {
                console.log('[AutoCourse] 列表页：翻页超过 10 次，终止以防死循环');
                return;
            }

            var allLinks = Array.from(document.querySelectorAll('a'));
            var candidates = [];

            allLinks.forEach(function (a) {
                var text = (a.innerText || '').trim();
                var href = a.getAttribute('href') || '';

                // 顶层 golearn（“我的课程”页）
                if (a.classList.contains('golearn')) {
                    var row1 = a.closest('tr') || a.closest('li') || a.closest('div');
                    var full1 = row1 ? row1.innerText.replace(/\s+/g, '') : text;
                    var hasProg1 = /\d+\s*%/.test(full1) || full1.indexOf('已完成') > -1;
                    if (!hasProg1) return;  // 这一行看不到进度，就不要当课程入口
                    candidates.push({ link: a, fullText: full1, kind: 'golearn', hasProgress: hasProg1 });
                    return;
                }

                // 课程内部“学习”按钮 / viewerforccvideo 链接
                if (text.indexOf('学习') > -1 || href.indexOf('viewerforccvideo.do') > -1) {
                    // 排除左侧菜单这种导航：href 又是 circleIndexRedirect 且就是当前页
                    if (href && href.indexOf('circleIndexRedirect.do') > -1) return;

                    var row = a.closest('tr') || a.closest('li') || a.closest('div');
                    var full = row ? row.innerText.replace(/\s+/g, '') : text;
                    var hasProg = /\d+\s*%/.test(full) || full.indexOf('已完成') > -1;

                    // 必须有“xx% / 已完成”这种进度信息，否则认为是杂项按钮
                    if (!hasProg) return;

                    candidates.push({ link: a, fullText: full, kind: 'inner', hasProgress: hasProg });
                }
            });

            console.log('[AutoCourse] 列表页：候选按钮数 =', candidates.length);

            if (!candidates.length) {
                console.log('[AutoCourse] 列表页：没找到任何课程入口，不自动跳转');
                return;
            }

            // 先找“未完成”的：行文本里不包含 100% / 已完成
            for (var i = 0; i < candidates.length; i++) {
                var c = candidates[i];
                var t = c.fullText || '';
                if (t.indexOf('100%') > -1 || t.indexOf('已完成') > -1) continue;

                console.log('[AutoCourse] 列表页：进入未完成条目，文本 =', t);
                c.link.click();
                return;
            }

            // 当前页所有候选都 100%/已完成，看看有没有“下一页”
            var nextBtn = document.querySelector('.dataTables_paginate .next.paginate_button');
            if (nextBtn && !nextBtn.classList.contains('paginate_button_disabled')) {
                console.log('[AutoCourse] 列表页：本页课程全部完成，点击下一页继续查找未完成课程');
                nextBtn.click();
                // DataTables 是前端刷新，给一点时间等 DOM 更新，再继续扫描
                setTimeout(function () {
                    scanPage(loopDepth + 1);
                }, 1500);
                return;
            }

            // 没有下一页了，说明所有页都已经 100%
            console.log('[AutoCourse] 列表页：所有页课程都 100%/已完成，认为当前班级已刷完');
        }

        // 页面初次加载后 3 秒开始扫描第一页
        setTimeout(function () {
            scanPage(0);
        }, 3000);
    }

    // ===================== 场景分发 =====================

    if (location.href.indexOf('circleIndexRedirect.do') > -1 &&
        location.href.indexOf('action=toNewMyClass') > -1) {

        autoEnterFromList();

    } else if (location.href.indexOf('viewerforccvideo.do') > -1) {

        console.log('[AutoCourse] 视频页逻辑启动');
        setInterval(function () {
            var buttons = document.querySelectorAll('button, a, .layui-layer-btn0');
            buttons.forEach(function (btn) {
                var text = btn.innerText || '';
                if (text.indexOf('继续') > -1 ||
                    text.indexOf('确定') > -1 ||
                    text.indexOf('知道') > -1) {
                    console.log('[AutoCourse] 点击网站弹窗按钮 =', text);
                    btn.click();
                }
            });
        }, 3000);

        initCoursePage();
        startMonitor();
    }

})();
