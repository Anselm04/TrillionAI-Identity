import 'developer_client_receipt.dart';
import 'service_credentials.dart';
import 'package:flutter/material.dart';


class DeveloperApplications extends StatefulWidget {
  const DeveloperApplications({
    super.key, required this.request, required this.requestMutation, required this.isCurrentSession,
  });
  final Future<Map<String,dynamic>> Function(String,String,Object?) request;
  final Future<Map<String,dynamic>> Function(String,String,int,Object?) requestMutation;
  final bool Function() isCurrentSession;
  @override State<DeveloperApplications> createState()=>_DeveloperApplicationsState();
}
class _DeveloperApplicationsState extends State<DeveloperApplications> {
  final name=TextEditingController(), redirects=TextEditingController();
  List<Map<String,dynamic>> orgs=[], clients=[];
  String? org, cursor;
  String kind='public', message='';
  bool busy=false;
  bool get current => mounted && widget.isCurrentSession();
  @override void dispose(){name.dispose();redirects.dispose();super.dispose();}
  String path(String id)=>'/v1/organisations/${Uri.encodeComponent(id)}/clients';
  Future<void> run(Future<void> Function() action) async {
    if(busy||!current)return;
    setState((){busy=true;message='';});
    try{await action();}catch(e){if(current)setState(()=>message=e.toString());}
    finally{if(current)setState(()=>busy=false);}
  }
  Future<void> loadOrgs() async {
    setState((){orgs=[];org=null;clients=[];cursor=null;});
    final r=await widget.request('GET','/v1/organisations',null);
    if(!current)return;
    final choices=readDeveloperOrganisations(r);
    if(choices==null) throw StateError('The organisation list could not be verified.');
    setState(()=>orgs=choices);
  }
  Future<void> load(String id,{String? after}) async {
    final old=clients;
    try {
      final r=await widget.request('GET',path(id)+(after==null?'':'?after=${Uri.encodeComponent(after)}'),null);
      if(!current||org!=id)return;
      final page=readDeveloperClients(r,after);
      if(page==null) throw StateError('Application registry could not be verified.');
      setState((){clients=after==null?page.clients:[...old,...page.clients];cursor=page.cursor;});
    } catch (_) {
      if(current&&org==id)setState((){clients=[];cursor=null;});
      throw StateError('Application registry could not be verified. Refresh the organisation before trying again.');
    }
  }
  Future<void> register() async {
    final id=org;
    if(id==null||name.text.trim().isEmpty)return;
    final urls=redirects.text.split(RegExp(r'\r?\n')).map((v)=>v.trim()).where((v)=>v.isNotEmpty).toList();
    if(urls.isEmpty)throw StateError('Enter at least one HTTPS callback URL.');
    final expectedName=name.text.trim(), expectedKind=kind;
    Map<String,dynamic> receipt;
    try {
      receipt=await widget.requestMutation('POST',path(id),201,
        {'name':expectedName,'client_type':expectedKind,'redirect_uris':urls});
    } catch (_) {
      if(current) setState((){clients=[];cursor=null;});
      throw StateError('Registration status is unknown. Refresh the application registry before trying again.');
    }
    if(!current)return;
    if(!registeredDeveloperClient(receipt,expectedName,expectedKind,urls)){
      setState((){clients=[];cursor=null;});
      throw StateError('Registration status is unknown. Refresh the application registry before trying again.');
    }
    name.clear();redirects.clear();
    setState(()=>message='Application registered.');
    await load(id);
  }
  Future<void> revoke(String id,String client) async {
    try {
      await widget.requestMutation('DELETE','${path(id)}/${Uri.encodeComponent(client)}',204,null);
    } catch (_) {
      if(current) setState((){clients=[];cursor=null;});
      throw StateError('Revocation could not be verified. Refresh the application registry before trying again.');
    }
    if(!current)return;
    setState(()=>clients=clients.where((row)=>row['id']!=client).toList());
    await load(id);
    if(current)setState(()=>message='Application registration revoked.');
  }
  @override Widget build(BuildContext context)=>Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
    const Divider(),const Text('Developer applications',style:TextStyle(fontWeight:FontWeight.bold)),
    const Text('Manage registration metadata. OAuth sign-in is not yet available through this registry.'),
    OutlinedButton(onPressed:busy?null:()=>run(loadOrgs),child:const Text('Refresh organisations')),
    DropdownButton<String>(isExpanded:true,value:org,hint:const Text('Select organisation'),items:orgs.map((o)=>DropdownMenuItem<String>(value:o['id'] as String,child:Text(o['name'] as String))).toList(),onChanged:busy?null:(id){setState((){org=id;clients=[];cursor=null;});if(id!=null)run(()=>load(id));}),
    if(org!=null)...[
      OutlinedButton(onPressed:busy?null:()=>run(()=>load(org!)),child:const Text('Refresh application registry')),
      TextField(controller:name,maxLength:100,enabled:!busy,decoration:const InputDecoration(labelText:'Application name')),
      DropdownButton<String>(value:kind,items:const [DropdownMenuItem(value:'public',child:Text('Public')),DropdownMenuItem(value:'confidential',child:Text('Confidential'))],onChanged:busy?null:(v){if(v!=null)setState(()=>kind=v);}),
      TextField(controller:redirects,enabled:!busy,maxLines:4,decoration:const InputDecoration(labelText:'HTTPS callback URLs (one per line)')),
      ElevatedButton(onPressed:busy?null:()=>run(register),child:const Text('Register application')),
      for(final c in clients) Card(child:ListTile(title:Text(c['name'].toString()),subtitle:Text('${c['id']}\n${c['client_type']} — ${c['revoked_at']==null?'Registered':'Revoked'}\n${(c['redirect_uris'] as List).join('\n')}'),trailing:c['revoked_at']!=null?null:TextButton(onPressed:busy?null:()async {final id=org;final ok=await showDialog<bool>(context:context,builder:(ctx)=>AlertDialog(title:const Text('Revoke registration?'),actions:[TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const Text('Cancel')),TextButton(onPressed:()=>Navigator.pop(ctx,true),child:const Text('Revoke'))]));if(ok==true&&current&&id!=null&&org==id)await run(()=>revoke(id,c['id'] as String));},child:const Text('Revoke')))),
      for(final c in clients)
        if(c['client_type']=='confidential'&&c['revoked_at']==null)
          ServiceCredentials(key:ValueKey('service:${org!}:${c['id']}'),request:widget.request,requestMutation:widget.requestMutation,isCurrentSession:widget.isCurrentSession,organisationId:org!,clientId:c['id'] as String),
      if(cursor!=null) OutlinedButton(onPressed:busy?null:()=>run(()=>load(org!,after:cursor)),child:const Text('Load more')),
    ],
    if(message.isNotEmpty) Text(message),
  ]);
}
