// Small x64 .NET Framework bridge for the Windows primitives Node lacks.
// This process holds the sole (non-inheritable, unnamed) job handle.
using System;
using System.Diagnostics;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

static class Job {
    [DllImport("kernel32", SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attr, string name);
    [DllImport("kernel32", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job, int kind, byte[] data, int size);
    [DllImport("kernel32", SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job, int kind, out Accounting info, int size, IntPtr returned);
    [DllImport("kernel32", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32", SetLastError=true)] static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool member);
    [DllImport("kernel32", SetLastError=true)] static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32", SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32", SetLastError=true)] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
    [DllImport("advapi32", SetLastError=true)] static extern bool OpenProcessToken(IntPtr process, int access, out IntPtr token);
    [DllImport("advapi32", SetLastError=true)] static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr data, int size, out int length);
    [DllImport("advapi32")] static extern IntPtr GetSidSubAuthority(IntPtr sid, int index);
    [DllImport("ntdll")] static extern int NtQueryInformationProcess(IntPtr process, int kind, [Out] IntPtr[] data, int size, IntPtr returned);

    [StructLayout(LayoutKind.Sequential)]
    struct Accounting {
        public long user, kernel, periodUser, periodKernel;
        public uint pageFaults, total, active, terminated;
    }

    static void Check(bool ok) {
        if (!ok) throw new Win32Exception();
    }

    static Accounting Counts(IntPtr job) {
        Accounting info;
        Check(QueryInformationJobObject(job, 1, out info, Marshal.SizeOf(typeof(Accounting)), IntPtr.Zero));
        return info;
    }

    static IntPtr Parent(IntPtr process) {
        var basic = new IntPtr[6]; // PROCESS_BASIC_INFORMATION, x64
        Check(NtQueryInformationProcess(process, 0, basic, 48, IntPtr.Zero) == 0);
        return basic[5];
    }

    static int Integrity(IntPtr process) {
        IntPtr token;
        Check(OpenProcessToken(process, 8, out token)); // TOKEN_QUERY
        var label = Marshal.AllocHGlobal(256);
        try {
            int length;
            Check(GetTokenInformation(token, 25, label, 256, out length)); // TokenIntegrityLevel
            return Marshal.ReadInt32(GetSidSubAuthority(Marshal.ReadIntPtr(label), 0));
        } finally {
            Marshal.FreeHGlobal(label);
            CloseHandle(token);
        }
    }

    static int Inspect(IntPtr job, int pid) {
        var handle = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
        Check(handle != IntPtr.Zero);
        try {
            bool member;
            Check(IsProcessInJob(handle, job, out member) && member);
            return Integrity(handle);
        } finally { CloseHandle(handle); }
    }

    static void Supervise(IntPtr job, Process worker) {
        // JOBOBJECT_EXTENDED_LIMIT_INFORMATION (x64), BasicLimitInformation.LimitFlags
        var limits = new byte[144];
        BitConverter.GetBytes(0x2000).CopyTo(limits, 16); // KILL_ON_JOB_CLOSE, no breakaway
        Check(SetInformationJobObject(job, 9, limits, limits.Length));
        var self = Process.GetCurrentProcess();
        if (Parent(worker.Handle) != Parent(self.Handle) || Integrity(worker.Handle) != 8192)
            throw new InvalidOperationException();
        Check(AssignProcessToJobObject(job, worker.Handle));
        Console.WriteLine("ready");
        Process browserProcess = null;
        var input = Task.Run(() => Console.ReadLine());
        while (!worker.WaitForExit(10)) {
            if (!input.IsCompleted) continue;
            if (input.Result == null || input.Result == "stop") break;
            if (input.Result == "crash" && browserProcess != null) {
                browserProcess.Kill(); // retained process handle already checked as a member
                input = Task.Run(() => Console.ReadLine());
                continue;
            }
            var fields = input.Result.Split(' ');
            if (fields.Length != 3 || fields[0] != "inspect") throw new InvalidOperationException();
            browserProcess = Process.GetProcessById(int.Parse(fields[1]));
            bool owned;
            Check(IsProcessInJob(browserProcess.Handle, job, out owned) && owned && browserProcess.Id != worker.Id);
            int browser = Integrity(browserProcess.Handle);
            int renderer = Inspect(job, int.Parse(fields[2]));
            Console.WriteLine("integrity {0} {1}", browser, renderer);
            input = Task.Run(() => Console.ReadLine());
        }
        var remaining = Counts(job).active;
        Check(TerminateJobObject(job, 1));
        var deadline = Stopwatch.StartNew();
        while (Counts(job).active != 0 && deadline.ElapsedMilliseconds < 4000)
            System.Threading.Thread.Sleep(10);
        var final = Counts(job);
        Console.WriteLine("exit {0} {1} {2}", final.total, final.active, remaining);
    }

    static int Main(string[] args) {
        var job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return 1;
        try {
            using (var worker = Process.GetProcessById(int.Parse(args[0]))) Supervise(job, worker);
            return 0;
        } catch (Exception error) {
            Console.WriteLine("error " + error.HResult);
            return 1;
        } finally { CloseHandle(job); }
    }
}
