let refreshDisplayTimeout;
let previousValues = [3, 5, 10, 30];
let editing = false;

function callBg(message) {
    return new Promise((resolve) => {
        chrome.runtime.sendMessage(message, function(response) {
            resolve(response);
        });
    });
}

document.addEventListener('DOMContentLoaded', function () {
    load();
    document.querySelector('#start').addEventListener('click', setTimer);
    document.querySelector('#cancel').addEventListener('click', cancel);
    document.querySelector('#wrench').addEventListener('click', swap);
    document.querySelector('#pause').addEventListener('click', pauseTimer);
    document.querySelector('#resume').addEventListener('click', resumeTimer);
    document.querySelector('#restart').addEventListener('click', restartTimer);
    document.querySelector('#chk-focus-mode').addEventListener('change', toggleFocusMode);
    document.querySelector('#focus-confirm-cancel').addEventListener('click', cancelFocusConfirm);
    document.querySelector('#focus-confirm-pause').addEventListener('click', confirmPause);
    document.addEventListener('keydown', handleKeydown);
});

function show(section)
{
    document.getElementById(section).style.display = "block";
}

function showInline(section)
{
    document.getElementById(section).style.display = "inline";
}

function hide(section)
{
    document.getElementById(section).style.display = "none";
}

async function load()
{
    hide("settings");
    hide("modify");
    hide("resume");
    hide("focus-confirm");
    hide("focus-indicator");
    editing = false;

    // if timer is paused, show resume button and hide pause button
    const state = await callBg({action: 'getState'});
    loadFocusMode(state);

    if (state && state.pauseDate)
    {
        showInline("resume");
        hide("pause");
        setProgressPaused(true);
    }
    else
    {
        setProgressPaused(false);
    }

    // loads custom times if they exist
    for(var i = 0; i < document.choices.radio.length; i++)
        if(localStorage[i] && isValid(localStorage[i]))
            document.getElementById("s"+i).textContent = localStorage[i];

    // if timer is off, show settings
    if (!state || (!state.alarmDate && !state.setDate))
    {
        show("settings");
        hide("display");
    }
    // else, show countdown
    else
    {
        show("display");
        updateFocusIndicator();
        refreshDisplay();
        show("modify");
    }
}

function loadFocusMode(state)
{
    var stored = localStorage.getItem('focusMode');
    var enabled = stored !== null ? stored === 'true' : !!(state && state.focusMode);
    document.getElementById('chk-focus-mode').checked = enabled;
    localStorage.setItem('focusMode', enabled ? 'true' : 'false');
    if (state && !!state.focusMode !== enabled)
        callBg({action: 'setFocusMode', enabled: enabled});
}

function toggleFocusMode()
{
    var enabled = isFocusModeEnabled();
    localStorage.setItem('focusMode', enabled ? 'true' : 'false');
    callBg({action: 'setFocusMode', enabled: enabled});
}

function isFocusModeEnabled()
{
    var checkbox = document.getElementById('chk-focus-mode');
    return !!(checkbox && checkbox.checked);
}

function updateFocusIndicator()
{
    if (isFocusModeEnabled())
        show("focus-indicator");
    else
        hide("focus-indicator");
}

function setProgressPaused(paused)
{
    var progress = document.getElementById("progress");
    if (!progress) return;
    if (paused)
    {
        progress.classList.remove("progress-success", "active");
        progress.classList.add("progress-warning");
    }
    else
    {
        progress.classList.remove("progress-warning");
        progress.classList.add("progress-success", "active");
    }
}

function getChoice()
{
    // find selected RADIO, RETURN selected value
    var num;
    for(var i = 0; i < document.choices.radio.length; i++)
    {
        var span = document.getElementById("s"+i);
        if (!span) continue;

        if(document.choices.radio[i].checked == true)
            num = parseInt(span.textContent);
    }
    return num;
}

function swap()
{
    editing = true;

    // swap text with fields
    for(var i = 0; i < document.choices.radio.length; i++)
    {
        var span = document.getElementById("s"+i);
        if (!span) continue;
        var num = parseInt(span.textContent);


        previousValues[i] = num;

        var html = "<input class='input-mini' type='text' name='custom' id='c"+i;
        html += "' value='"+num;
        html += "'>";
        // used to select on click and auto save on change

        span.innerHTML = html;
    }

    // swap edit button with done button
    var butt = document.getElementById("swapper");
    butt.innerHTML = "<a href='#' id='done' class='btn'><i class='icon-ok'></i></a>";
    document.querySelector('#done').addEventListener('click', swapBack);
}

function swapBack()
{
    // swap fields with text
    for(var i = 0; i < document.choices.radio.length; i++)
    {
        var span = document.getElementById("s"+i);
        if (!span) continue;
        var num = parseInt(document.getElementById("c"+i).value);

        if(isValid(num))
        {
            localStorage[i] = num;
            span.textContent = num;
        }
        else
            span.textContent = previousValues[i];
    }

    // swap done button with edit button
    var butt = document.getElementById("swapper");
    butt.innerHTML = "<a href='#' id='wrench' class='btn'><i class='icon-wrench'></i></a>";
    document.querySelector('#wrench').addEventListener('click', swap);

    editing = false;
}

async function setTimer()
{
    // make sure we're dealing with text not fields
    if(editing)
        swapBack();

    // SET background timer for selected number
    // HIDE settings, DISPLAY countdown

    var num = getChoice();

    if (isValidChoice())
    {
        if(isValid(num))
        {
            await callBg({action: 'setAlarm', millis: num * 60000});
        }
        else if (isStopwatchChecked())
        {
            await callBg({action: 'startStopwatch', millis: 0});
        }
        hide("settings");
        hide("focus-confirm");
        hide("resume");
        showInline("pause");
        setProgressPaused(false);
        show("modify");
        show("display");
        updateFocusIndicator();
        refreshDisplay();
    }
    else
        await callBg({action: 'error'});
}

function isValidChoice()
{
    return isValid(getChoice()) || isStopwatchChecked();
}

// Returns true if 0 <= amt <= 240
function isValid(amt)
{
    if(isNaN(amt) || (amt == null))
        return false;
    else if((amt < 0) || (amt > 240))
        return false;
    else
        return true;
}

async function refreshDisplay()
{
    const disp = await callBg({action: 'getDisplay'});
    if (!disp || (!disp.stopwatchMode && disp.timeLeftString === null))
    {
        clearTimeout(refreshDisplayTimeout);
        hide("focus-confirm");
        hide("focus-indicator");
        hide("display");
        hide("modify");
        show("settings");
        return;
    }

    if(disp.stopwatchMode)
    {
        document.getElementById("bar").textContent = disp.timePassedString || '';
        document.getElementById("bar").style.width = "100%";
    }
    else
    {
        const percent = disp ? disp.percent : 0;
        if(percent < 15)
            document.getElementById("bar").style.color = "grey";
        else
            document.getElementById("bar").style.color = "";
        document.getElementById("bar").textContent = disp.timeLeftString || '';
        document.getElementById("bar").style.width = percent + "%";
    }

    refreshDisplayTimeout = setTimeout(refreshDisplay, 100);
}

function pauseTimer()
{
    if (isFocusModeEnabled())
    {
        openFocusConfirm();
        return;
    }

    executePause();
}

function executePause()
{
    hide("focus-confirm");
    show("modify");
    hide("pause");
    showInline("resume");
    setProgressPaused(true);
    callBg({action: 'pause'});
    clearTimeout(refreshDisplayTimeout);
}

function openFocusConfirm()
{
    hide("modify");
    show("focus-confirm");
    document.getElementById("focus-confirm-cancel").focus();
}

function cancelFocusConfirm()
{
    hide("focus-confirm");
    show("modify");
}

async function confirmPause()
{
    const state = await callBg({action: 'getState'});
    if (!state || (!state.alarmDate && !state.setDate))
    {
        hide("focus-confirm");
        hide("focus-indicator");
        hide("display");
        hide("modify");
        show("settings");
        return;
    }

    executePause();
}

function handleKeydown(event)
{
    if (event.key === 'Escape' && isFocusConfirmVisible())
    {
        event.preventDefault();
        cancelFocusConfirm();
    }
}

function isFocusConfirmVisible()
{
    var dialog = document.getElementById("focus-confirm");
    return !!(dialog && dialog.style.display !== "none" && dialog.style.display !== "");
}

function resumeTimer()
{
    hide("focus-confirm");
    hide("resume");
    showInline("pause");
    setProgressPaused(false);
    refreshDisplay();
    callBg({action: 'resume'});
}

function restartTimer()
{
    hide("focus-confirm");
    hide("resume");
    showInline("pause");
    setProgressPaused(false);
    refreshDisplay();
    callBg({action: 'restart'});
}

function cancel()
{
    clearTimeout(refreshDisplayTimeout);
    callBg({action: 'turnOff'});
    setProgressPaused(false);
    hide("focus-confirm");
    hide("focus-indicator");
    hide("display");
    show("settings");
    hide("modify");
    // nothing else needed; state lives in service worker
}

function isStopwatchChecked()
{
    return document.getElementById('chk-stopwatch').checked == true;
}