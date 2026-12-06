import React, { createContext, useContext, useEffect, useState } from "react";

const WorkspaceContext = createContext(null);
const WorkspaceUpdateContext = createContext(null);

export function SidebarWorkspaceProvider({ children }) {
    const [workspace, setWorkspace] = useState(null);
    return (
        <WorkspaceUpdateContext.Provider value={setWorkspace}>
            <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>
        </WorkspaceUpdateContext.Provider>
    );
}

export const useSidebarWorkspace = () => useContext(WorkspaceContext);

export function usePublishSidebarWorkspace(workspace) {
    const setWorkspace = useContext(WorkspaceUpdateContext);
    useEffect(() => { setWorkspace?.(workspace); }, [setWorkspace, workspace]);
    useEffect(() => () => setWorkspace?.(null), [setWorkspace]);
}
